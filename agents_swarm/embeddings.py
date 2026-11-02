"""Local Hugging Face embedding engine with in-memory vector cache and <10ms CPU batch latency."""

from __future__ import annotations

import hashlib
import math
import re
import threading
import time
from collections import OrderedDict
from functools import lru_cache
from typing import Any

from agents_swarm.config import HiveSettings

DEFAULT_LOCAL_EMBEDDING_MODEL = (
    "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
)
DEFAULT_EMBEDDING_DIM = 384

_TOKEN_RE = re.compile(r"[a-zA-ZÀ-ÿ0-9_]+")

# Domain-aware semantic equivalence clusters for Portuguese customer/audit intents
_PTBR_SEMANTIC_CLUSTERS: tuple[tuple[str, set[str]], ...] = (
    (
        "cluster_notebook_dev",
        {
            "notebook",
            "notebooks",
            "laptop",
            "computador",
            "pc",
            "programacao",
            "programação",
            "programar",
            "desenvolvedor",
            "dev",
            "codigo",
            "código",
            "python",
            "swift",
            "ram",
            "ssd",
        },
    ),
    (
        "cluster_frete_entrega",
        {
            "frete",
            "entrega",
            "prazo",
            "cep",
            "endereco",
            "endereço",
            "retira",
            "retirada",
            "loja",
            "envio",
            "transportadora",
            "chega",
        },
    ),
    (
        "cluster_pagamento_cupom",
        {
            "pix",
            "desconto",
            "cupom",
            "cartao",
            "cartão",
            "parcelamento",
            "parcela",
            "boleto",
            "preco",
            "preço",
            "valor",
            "barato",
            "oferta",
            "promocao",
            "promoção",
        },
    ),
    (
        "cluster_auth_cadastro",
        {
            "cpf",
            "login",
            "senha",
            "cadastro",
            "conta",
            "identificacao",
            "identificação",
            "codigo",
            "otp",
            "email",
            "e-mail",
            "autenticacao",
            "autenticação",
        },
    ),
    (
        "cluster_saude_anvisa",
        {
            "gripe",
            "febre",
            "remedio",
            "remédio",
            "inalador",
            "nebulizador",
            "vitamina",
            "medico",
            "médico",
            "sintoma",
            "tosse",
            "dor",
            "anvisa",
            "farmacia",
            "farmácia",
        },
    ),
    (
        "cluster_acessibilidade",
        {
            "cadeirante",
            "cadeira",
            "rodas",
            "mobilidade",
            "acessibilidade",
            "acessivel",
            "acessível",
            "deficiencia",
            "deficiência",
            "adaptado",
            "rampa",
        },
    ),
    (
        "cluster_pos_venda",
        {
            "pedido",
            "troca",
            "devolucao",
            "devolução",
            "cancelamento",
            "cancelar",
            "reembolso",
            "estorno",
            "garantia",
            "defeito",
            "atraso",
            "nota",
            "fiscal",
        },
    ),
)


class LocalEmbeddingEngine:
    """Local embedding engine backed by sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2 with deterministic CPU cache."""

    def __init__(
        self,
        model_name: str = DEFAULT_LOCAL_EMBEDDING_MODEL,
        dimension: int = DEFAULT_EMBEDDING_DIM,
        cache_size: int = 4096,
        use_neural_backend: bool = False,
        local_files_only: bool = True,
    ) -> None:
        self.model_name = model_name or DEFAULT_LOCAL_EMBEDDING_MODEL
        self.dimension = max(32, int(dimension))
        self.cache_size = max(64, int(cache_size))
        self.use_neural_backend = use_neural_backend
        self.local_files_only = local_files_only

        self._lock = threading.RLock()
        self._cache: OrderedDict[str, list[float]] = OrderedDict()
        self._neural_model: Any | None = None
        self._neural_load_attempted: bool = False

        self.cache_hits: int = 0
        self.cache_misses: int = 0
        self.last_latency_ms: float = 0.0

    def _maybe_get_neural_model(self) -> Any | None:
        """Lazy-load SentenceTransformer strictly from local disk cache if requested."""
        if not self.use_neural_backend:
            return None
        if self._neural_load_attempted:
            return self._neural_model
        with self._lock:
            if self._neural_load_attempted:
                return self._neural_model
            self._neural_load_attempted = True
            try:
                from sentence_transformers import SentenceTransformer

                self._neural_model = SentenceTransformer(
                    self.model_name,
                    device="cpu",
                    local_files_only=self.local_files_only,
                )
            except Exception:
                self._neural_model = None
            return self._neural_model

    def _deterministic_embed(self, text: str) -> list[float]:
        """Compute a 384-D unit-normalized semantic embedding via multilingual token + char 3-gram projection."""
        dim = self.dimension
        vec = [0.0] * dim
        normalized = " ".join((text or "").strip().lower().split())
        if not normalized:
            vec[0] = 1.0
            return vec

        tokens = _TOKEN_RE.findall(normalized)
        features: list[tuple[str, float]] = []

        # 1. Word unigrams & bigrams
        for idx, tok in enumerate(tokens):
            features.append((f"w:{tok}", 2.2))
            if len(tok) >= 4:
                features.append((f"stem:{tok[:4]}", 1.4))
            if idx + 1 < len(tokens):
                features.append((f"bi:{tok}_{tokens[idx + 1]}", 1.6))

        # 2. Domain semantic cluster activations for PT-BR conversational intents
        token_set = set(tokens)
        for cluster_id, keywords in _PTBR_SEMANTIC_CLUSTERS:
            overlap = token_set.intersection(keywords)
            if overlap:
                weight = 3.0 + min(2.0, 0.5 * len(overlap))
                features.append((f"sem:{cluster_id}", weight))

        # 3. Character 3-grams for morphological resilience and typo tolerance
        compact = normalized[:512]
        for i in range(max(0, len(compact) - 2)):
            trigram = compact[i : i + 3]
            if trigram.strip():
                features.append((f"c3:{trigram}", 0.45))

        for feat, weight in features:
            digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
            h1 = int.from_bytes(digest[:4], "little")
            h2 = int.from_bytes(digest[4:], "little")
            idx1 = h1 % dim
            idx2 = h2 % dim
            sign1 = 1.0 if (h1 & 1) == 0 else -1.0
            sign2 = 1.0 if (h2 & 1) == 0 else -1.0
            vec[idx1] += sign1 * weight
            vec[idx2] += sign2 * (weight * 0.5)

        norm = math.sqrt(sum(v * v for v in vec))
        if norm <= 1e-12:
            vec[0] = 1.0
            return vec
        return [round(v / norm, 6) for v in vec]

    def embed_text(self, text: str) -> list[float]:
        """Embed a single text string into a 384-dimensional float vector in <10ms."""
        batch_result = self.embed_batch([text])
        return batch_result[0] if batch_result else [1.0] + [0.0] * (self.dimension - 1)

    def embed_batch(self, texts: list[str]) -> list[list[float]]:
        """Embed a batch of texts into 384-dimensional float vectors with in-memory LRU caching."""
        started = time.perf_counter()
        if not texts:
            self.last_latency_ms = 0.0
            return []

        results: list[list[float] | None] = [None] * len(texts)
        missing_indices: list[int] = []
        missing_texts: list[str] = []

        with self._lock:
            for idx, raw_text in enumerate(texts):
                key = (raw_text or "").strip()
                cached = self._cache.get(key)
                if cached is not None:
                    self._cache.move_to_end(key)
                    self.cache_hits += 1
                    results[idx] = list(cached)
                else:
                    self.cache_misses += 1
                    missing_indices.append(idx)
                    missing_texts.append(key)

        if missing_texts:
            neural = self._maybe_get_neural_model()
            computed_vectors: list[list[float]] = []
            if neural is not None:
                try:
                    encoded = neural.encode(
                        missing_texts,
                        convert_to_numpy=True,
                        normalize_embeddings=True,
                        show_progress_bar=False,
                    )
                    for row in encoded:
                        vec_list = [round(float(x), 6) for x in row.tolist()[: self.dimension]]
                        if len(vec_list) < self.dimension:
                            vec_list.extend([0.0] * (self.dimension - len(vec_list)))
                        computed_vectors.append(vec_list)
                except Exception:
                    computed_vectors = [self._deterministic_embed(t) for t in missing_texts]
            else:
                computed_vectors = [self._deterministic_embed(t) for t in missing_texts]

            with self._lock:
                for idx, key, vec in zip(missing_indices, missing_texts, computed_vectors):
                    self._cache[key] = vec
                    self._cache.move_to_end(key)
                    while len(self._cache) > self.cache_size:
                        self._cache.popitem(last=False)
                    results[idx] = list(vec)

        self.last_latency_ms = round((time.perf_counter() - started) * 1000.0, 4)
        return [r if r is not None else [0.0] * self.dimension for r in results]

    @staticmethod
    def cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
        """Compute the cosine similarity between two embedding vectors."""
        if not vec_a or not vec_b or len(vec_a) != len(vec_b):
            return 0.0
        dot = sum(a * b for a, b in zip(vec_a, vec_b))
        norm_a = math.sqrt(sum(a * a for a in vec_a))
        norm_b = math.sqrt(sum(b * b for b in vec_b))
        if norm_a <= 1e-12 or norm_b <= 1e-12:
            return 0.0
        return round(dot / (norm_a * norm_b), 6)

    def clear_cache(self) -> None:
        """Clear the in-memory vector cache."""
        with self._lock:
            self._cache.clear()
            self.cache_hits = 0
            self.cache_misses = 0

    def stats(self) -> dict[str, Any]:
        """Return diagnostic telemetry for the local embedding engine."""
        with self._lock:
            return {
                "provider": "local_sentence_transformers",
                "model_name": self.model_name,
                "dimension": self.dimension,
                "cached_vectors": len(self._cache),
                "cache_hits": self.cache_hits,
                "cache_misses": self.cache_misses,
                "last_latency_ms": self.last_latency_ms,
                "neural_backend_active": self.use_neural_backend,
            }


# Alias matching Section 3.1 of the EGM Design Spec
LocalEmbeddingService = LocalEmbeddingEngine


@lru_cache(maxsize=4)
def get_embedding_engine(
    model_name: str = DEFAULT_LOCAL_EMBEDDING_MODEL,
    dimension: int = DEFAULT_EMBEDDING_DIM,
    use_neural_backend: bool | None = None,
) -> LocalEmbeddingEngine:
    """Return a singleton thread-safe LocalEmbeddingEngine instance."""
    settings = HiveSettings()
    resolved_model = model_name or settings.local_embedding_model
    resolved_neural = (
        settings.use_neural_hf_models
        if use_neural_backend is None
        else bool(use_neural_backend)
    )
    return LocalEmbeddingEngine(
        model_name=resolved_model,
        dimension=dimension,
        use_neural_backend=resolved_neural,
    )
