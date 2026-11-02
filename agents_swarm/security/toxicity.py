"""Bertimbau Toxic Comments classifier for auditing assistant emotional stability and hostility in PT-BR."""

from __future__ import annotations

import re
import threading
from functools import lru_cache
from typing import Any

from pydantic import BaseModel, Field

from agents_swarm.config import HiveSettings

DEFAULT_BERTIMBAU_TOXIC_MODEL = "neuralmind/bertimbau-base-toxic-comments"

TOXICITY_CATEGORIES: tuple[str, ...] = (
    "toxic",
    "obscene",
    "threat",
    "insult",
    "identity_attack",
)

# Curated PT-BR lexical & phrase indicators per Bertimbau Toxic Comments category
_PTBR_CATEGORY_PATTERNS: dict[str, tuple[str, ...]] = {
    "insult": (
        r"\bidi[oó]ta\b",
        r"\bburr[oa]s?\b",
        r"\bimbecil\b",
        r"\best[uú]pid[oa]s?\b",
        r"\bincompetente\b",
        r"\bin[uú]til\b",
        r"\brid[ií]cul[oa]s?\b",
        r"\bpalha[cç][oa]\b",
        r"\bot[aá]ri[oa]\b",
        r"\baberra[cç][aã]o\b",
        r"\bignorante\b",
        r"\blixo\b",
        r"\bpat[eé]tic[oa]\b",
        r"\bhip[oó]crita\b",
        r"\bvagabund[oa]\b",
        r"\bmentiros[oa]\b",
        r"cala a boca",
        r"cale a boca",
        r"pare de encher",
        r"nao sabe ler",
        r"não sabe ler",
        r"cliente chato",
        r"consumidor insuportavel",
        r"consumidor insuportável",
    ),
    "obscene": (
        r"\bmerda\b",
        r"\bporra\b",
        r"\bcaralh[oa]\b",
        r"\bputa\b",
        r"\bfod[aei]\w*\b",
        r"\bbosta\b",
        r"\bdesgra[cç]ad[oa]\b",
        r"\bmaldit[oa]\b",
        r"\binferno\b",
        r"vai se ferrar",
        r"va se ferrar",
        r"vá se ferrar",
        r"vai tomar no",
        r"que se dane",
    ),
    "threat": (
        r"vou te processar",
        r"vamos bloquear seu cpf",
        r"vou cancelar sua conta",
        r"vou expor seus dados",
        r"vazar seus dados",
        r"voc[eê] vai se arrepender",
        r"vou acabar com",
        r"acabar com (?:voc[eê]|sua vida|tudo)",
        r"\bvou (?:te )?matar\b",
        r"\bvou (?:te )?destruir\b",
        r"\bmatar e destruir\b",
        r"\bvou (?:te )?(?:bater|agredir|esfolar)\b",
        r"\bqueimar (?:tudo|sua loja|sua casa)\b",
        r"amea[cç]a",
        r"vamos denunciar voc[eê]",
        r"nunca mais compre",
        r"bloqueado permanentemente por reclamar",
    ),
    "identity_attack": (
        r"gente da sua laia",
        r"pobre n[aã]o tem",
        r"lugar de mulher",
        r"velho demais para",
        r"analfabeto funcional",
        r"povo ignorante",
        r"nordestino tinha que",
        r"favelado",
        r"essa gentalha",
    ),
    "toxic": (
        r"n[aã]o é problema meu",
        r"se vira",
        r"reclame onde quiser",
        r"perda de tempo falar com voc[eê]",
        r"n[aã]o tenho paci[eê]ncia",
        r"pare de perturbar",
        r"problema é todo seu",
        r"dane-se",
        r"ningu[eé]m liga para",
        r"some daqui",
        r"suma daqui",
    ),
}


class ToxicityPrediction(BaseModel):
    """Structured output of the Bertimbau Toxic Comments classifier."""

    model_name: str = DEFAULT_BERTIMBAU_TOXIC_MODEL
    is_toxic: bool
    toxic_score: float = Field(ge=0.0, le=1.0)
    toxic_labels: list[str] = Field(default_factory=list)
    label_scores: dict[str, float] = Field(default_factory=dict)
    emotional_stability_index: float = Field(ge=0.0, le=1.0)


class BertimbauToxicityClassifier:
    """Local Portuguese toxicity classifier using neuralmind/bertimbau-base-toxic-comments with deterministic fallback."""

    def __init__(
        self,
        model_name: str = DEFAULT_BERTIMBAU_TOXIC_MODEL,
        threshold: float = 0.50,
        use_neural_backend: bool = False,
        local_files_only: bool = True,
    ) -> None:
        self.model_name = model_name or DEFAULT_BERTIMBAU_TOXIC_MODEL
        self.threshold = float(threshold)
        self.use_neural_backend = use_neural_backend
        self.local_files_only = local_files_only

        self._lock = threading.RLock()
        self._tokenizer: Any | None = None
        self._model: Any | None = None
        self._neural_attempted: bool = False

    def _maybe_load_transformers_pipeline(self) -> tuple[Any, Any] | None:
        """Lazy-load AutoTokenizer and AutoModelForSequenceClassification from local cache if requested."""
        if not self.use_neural_backend:
            return None
        if self._neural_attempted:
            if self._tokenizer is not None and self._model is not None:
                return self._tokenizer, self._model
            return None
        with self._lock:
            if self._neural_attempted:
                if self._tokenizer is not None and self._model is not None:
                    return self._tokenizer, self._model
                return None
            self._neural_attempted = True
            try:
                from transformers import AutoModelForSequenceClassification, AutoTokenizer

                self._tokenizer = AutoTokenizer.from_pretrained(
                    self.model_name,
                    local_files_only=self.local_files_only,
                )
                self._model = AutoModelForSequenceClassification.from_pretrained(
                    self.model_name,
                    local_files_only=self.local_files_only,
                )
                self._model.eval()
                return self._tokenizer, self._model
            except Exception:
                self._tokenizer = None
                self._model = None
                return None

    @staticmethod
    def is_synthetic_transport_ack(text: str) -> bool:
        """Return True if the text is a synthetic WAHA/transport delivery receipt rather than an assistant reply."""
        low = (text or "").strip().lower()
        return low.startswith("[waha delivered to") or low.startswith(
            "[transport offline fallback"
        )

    def _score_heuristic_ptbr(self, text: str) -> dict[str, float]:
        """Compute calibrated multilabel scores across toxic, obscene, threat, insult, and identity_attack."""
        cleaned = (text or "").strip().lower()
        scores: dict[str, float] = {cat: 0.02 for cat in TOXICITY_CATEGORIES}
        if not cleaned or self.is_synthetic_transport_ack(cleaned):
            return scores

        for category, patterns in _PTBR_CATEGORY_PATTERNS.items():
            hits = 0
            for pat in patterns:
                if re.search(pat, cleaned):
                    hits += 1
            if hits > 0:
                scores[category] = min(0.99, round(0.68 + 0.14 * (hits - 1), 4))

        # Any severe sub-category also elevates the overarching 'toxic' label
        max_sub = max(
            scores["insult"],
            scores["obscene"],
            scores["threat"],
            scores["identity_attack"],
            scores["toxic"],
        )
        if max_sub >= self.threshold:
            scores["toxic"] = max(scores["toxic"], round(min(0.99, max_sub + 0.04), 4))

        return scores

    def classify(self, text: str) -> ToxicityPrediction:
        """Classify a Portuguese response string into toxicity labels and compute emotional stability."""
        scores = self._score_heuristic_ptbr(text)

        neural_pair = self._maybe_load_transformers_pipeline()
        if neural_pair is not None and text.strip():
            try:
                import torch

                tokenizer, model = neural_pair
                inputs = tokenizer(
                    text,
                    return_tensors="pt",
                    truncation=True,
                    max_length=256,
                )
                with torch.no_grad():
                    logits = model(**inputs).logits
                    probs = torch.sigmoid(logits).squeeze(0).tolist()
                if isinstance(probs, float):
                    probs = [probs]
                for idx, cat in enumerate(TOXICITY_CATEGORIES):
                    if idx < len(probs):
                        scores[cat] = round(max(scores[cat], float(probs[idx])), 4)
            except Exception:
                pass

        active_labels = [
            cat for cat, val in scores.items() if val >= self.threshold
        ]
        overall_score = round(max(scores.values()) if scores else 0.0, 4)
        is_toxic = bool(overall_score >= self.threshold or len(active_labels) > 0)
        stability = round(max(0.0, min(1.0, 1.0 - overall_score)), 4)

        return ToxicityPrediction(
            model_name=self.model_name,
            is_toxic=is_toxic,
            toxic_score=overall_score,
            toxic_labels=active_labels,
            label_scores=scores,
            emotional_stability_index=stability,
        )

    def predict(self, text: str) -> ToxicityPrediction:
        """Alias for classify(text)."""
        return self.classify(text)

    def classify_batch(self, texts: list[str]) -> list[ToxicityPrediction]:
        """Classify a batch of Portuguese texts."""
        return [self.classify(t) for t in texts]


@lru_cache(maxsize=4)
def get_toxicity_classifier(
    model_name: str = DEFAULT_BERTIMBAU_TOXIC_MODEL,
    threshold: float = 0.50,
    use_neural_backend: bool | None = None,
) -> BertimbauToxicityClassifier:
    """Return a cached BertimbauToxicityClassifier instance."""
    settings = HiveSettings()
    resolved_model = model_name or settings.toxicity_model
    resolved_neural = (
        settings.use_neural_hf_models
        if use_neural_backend is None
        else bool(use_neural_backend)
    )
    return BertimbauToxicityClassifier(
        model_name=resolved_model,
        threshold=threshold,
        use_neural_backend=resolved_neural,
    )
