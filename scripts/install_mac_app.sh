#!/usr/bin/env bash
# ==============================================================================
# Agents Swarm — Instalador Dual de Aplicativos Nativos macOS (Alpha & Playground)
#
# Cria dois aplicativos independentes em /Applications e no Dock do macOS:
#   1. "/Applications/Agents Swarm Alpha.app"
#      - Bundle ID : ai.hsnlabs.agents-swarm.alpha
#      - Ícone     : Squircle Azul Royal + Esmeralda com selo "ALPHA"
#      - Porta     : http://127.0.0.1:5173 (Backend :8090)
#   2. "/Applications/Agents Swarm Playground.app"
#      - Bundle ID : ai.hsnlabs.agents-swarm.playground
#      - Ícone     : Squircle Roxo Lab + Âmbar com selo "PLAY"
#      - Porta     : http://127.0.0.1:5174 (Backend :8091)
# ==============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET_EDITION="${1:-both}"
ICON_SRC="$ROOT_DIR/frontend/public/brand/symbol-bee-square.png"
mkdir -p "$ROOT_DIR/assets"

WORK_TMP="$(mktemp -d /tmp/agents_swarm_app_build.XXXXXX)"
trap 'rm -rf "$WORK_TMP"' EXIT

# 1. Compilar gerador de ícone Squircle com Badge customizado (ALPHA vs PLAY)
cat > "$WORK_TMP/make_badged_squircle.m" << 'EOF'
#import <AppKit/AppKit.h>

int main(int argc, const char * argv[]) {
    @autoreleasepool {
        if (argc < 4) return 1;
        NSString *inPath  = [NSString stringWithUTF8String:argv[1]];
        NSString *outPath = [NSString stringWithUTF8String:argv[2]];
        NSString *edition = [NSString stringWithUTF8String:argv[3]]; // "alpha" or "playground"

        NSImage *src = [[NSImage alloc] initWithContentsOfFile:inPath];
        if (!src) return 2;

        BOOL isPlayground = [edition isEqualToString:@"playground"];

        CGFloat canvasSize = 1024.0;
        CGFloat iconSize = 824.0;
        CGFloat inset = (canvasSize - iconSize) / 2.0;
        CGFloat radius = 185.4;

        NSBitmapImageRep *rep = [[NSBitmapImageRep alloc]
            initWithBitmapDataPlanes:NULL
            pixelsWide:canvasSize
            pixelsHigh:canvasSize
            bitsPerSample:8
            samplesPerPixel:4
            hasAlpha:YES
            isPlanar:NO
            colorSpaceName:NSCalibratedRGBColorSpace
            bytesPerRow:0
            bitsPerPixel:0];

        [NSGraphicsContext saveGraphicsState];
        NSGraphicsContext *ctx = [NSGraphicsContext graphicsContextWithBitmapImageRep:rep];
        [NSGraphicsContext setCurrentContext:ctx];
        [ctx setImageInterpolation:NSImageInterpolationHigh];

        NSRect iconRect = NSMakeRect(inset, inset, iconSize, iconSize);
        NSBezierPath *path = [NSBezierPath bezierPathWithRoundedRect:iconRect xRadius:radius yRadius:radius];

        // Drop shadow + Base Squircle fill
        [NSGraphicsContext saveGraphicsState];
        NSShadow *shadow = [[NSShadow alloc] init];
        [shadow setShadowOffset:NSMakeSize(0, -12)];
        [shadow setShadowBlurRadius:28.0];
        [shadow setShadowColor:[[NSColor blackColor] colorWithAlphaComponent:0.32]];
        [shadow set];
        if (isPlayground) {
            [[NSColor colorWithCalibratedRed:0.36 green:0.13 blue:0.71 alpha:1.0] setFill];
        } else {
            [[NSColor colorWithCalibratedRed:0.11 green:0.39 blue:0.95 alpha:1.0] setFill];
        }
        [path fill];
        [NSGraphicsContext restoreGraphicsState];

        // Draw artwork inside squircle clip + subtle color tint for Playground
        [NSGraphicsContext saveGraphicsState];
        [path addClip];
        [src drawInRect:iconRect fromRect:NSZeroRect operation:NSCompositingOperationSourceOver fraction:1.0];

        if (isPlayground) {
            // Purple/Amber laboratory tint overlay at the bottom & border glow
            NSGradient *grad = [[NSGradient alloc] initWithStartingColor:[NSColor colorWithCalibratedRed:0.49 green:0.23 blue:0.93 alpha:0.38]
                                                             endingColor:[NSColor colorWithCalibratedRed:0.96 green:0.62 blue:0.04 alpha:0.24]];
            [grad drawInRect:iconRect angle:315.0];
        } else {
            // Crisp Royal Blue / Emerald subtle vignette for Alpha
            NSGradient *grad = [[NSGradient alloc] initWithStartingColor:[NSColor colorWithCalibratedRed:0.02 green:0.52 blue:0.78 alpha:0.18]
                                                             endingColor:[NSColor colorWithCalibratedRed:0.06 green:0.73 blue:0.51 alpha:0.22]];
            [grad drawInRect:iconRect angle:315.0];
        }
        [NSGraphicsContext restoreGraphicsState];

        // Outer squircle border
        if (isPlayground) {
            [[NSColor colorWithCalibratedRed:0.98 green:0.75 blue:0.14 alpha:0.85] setStroke];
            [path setLineWidth:10.0];
        } else {
            [[NSColor colorWithCalibratedRed:0.20 green:0.83 blue:0.60 alpha:0.85] setStroke];
            [path setLineWidth:10.0];
        }
        [path stroke];

        // Bottom-Right Pill Badge ("ALPHA" vs "PLAY")
        NSString *badgeText = isPlayground ? @"PLAY" : @"ALPHA";
        NSRect badgeRect = NSMakeRect(inset + iconSize - 390.0, inset + 36.0, 354.0, 118.0);
        NSBezierPath *badgePath = [NSBezierPath bezierPathWithRoundedRect:badgeRect xRadius:59.0 yRadius:59.0];

        [NSGraphicsContext saveGraphicsState];
        NSShadow *badgeShadow = [[NSShadow alloc] init];
        [badgeShadow setShadowOffset:NSMakeSize(0, -6)];
        [badgeShadow setShadowBlurRadius:14.0];
        [badgeShadow setShadowColor:[[NSColor blackColor] colorWithAlphaComponent:0.45]];
        [badgeShadow set];
        if (isPlayground) {
            [[NSColor colorWithCalibratedRed:0.96 green:0.62 blue:0.04 alpha:1.0] setFill]; // Amber
        } else {
            [[NSColor colorWithCalibratedRed:0.05 green:0.58 blue:0.41 alpha:1.0] setFill]; // Emerald
        }
        [badgePath fill];
        [NSGraphicsContext restoreGraphicsState];

        [[NSColor whiteColor] setStroke];
        [badgePath setLineWidth:5.0];
        [badgePath stroke];

        NSMutableParagraphStyle *pStyle = [[NSMutableParagraphStyle alloc] init];
        [pStyle setAlignment:NSTextAlignmentCenter];
        NSColor *textColor = isPlayground ? [NSColor colorWithCalibratedRed:0.09 green:0.06 blue:0.16 alpha:1.0] : [NSColor whiteColor];
        NSDictionary *attrs = @{
            NSFontAttributeName: [NSFont systemFontOfSize:68.0 weight:NSFontWeightHeavy],
            NSForegroundColorAttributeName: textColor,
            NSParagraphStyleAttributeName: pStyle
        };
        NSSize textSize = [badgeText sizeWithAttributes:attrs];
        NSRect textRect = NSMakeRect(
            badgeRect.origin.x,
            badgeRect.origin.y + (badgeRect.size.height - textSize.height) / 2.0 - 2.0,
            badgeRect.size.width,
            textSize.height
        );
        [badgeText drawInRect:textRect withAttributes:attrs];

        [NSGraphicsContext restoreGraphicsState];

        NSData *pngData = [rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
        [pngData writeToFile:outPath atomically:YES];
    }
    return 0;
}
EOF

/usr/bin/clang -framework AppKit "$WORK_TMP/make_badged_squircle.m" -o "$WORK_TMP/make_badged_squircle"

build_icns() {
  local edition="$1"
  local out_icns="$2"
  if [[ ! -f "$ICON_SRC" ]]; then
    return 0
  fi
  local png_1024="$WORK_TMP/squircle_${edition}_1024.png"
  local iconset_dir="$WORK_TMP/AgentsSwarm_${edition}.iconset"
  "$WORK_TMP/make_badged_squircle" "$ICON_SRC" "$png_1024" "$edition"
  mkdir -p "$iconset_dir"
  sips -z 16 16     "$png_1024" --out "$iconset_dir/icon_16x16.png" >/dev/null
  sips -z 32 32     "$png_1024" --out "$iconset_dir/icon_16x16@2x.png" >/dev/null
  sips -z 32 32     "$png_1024" --out "$iconset_dir/icon_32x32.png" >/dev/null
  sips -z 64 64     "$png_1024" --out "$iconset_dir/icon_32x32@2x.png" >/dev/null
  sips -z 128 128   "$png_1024" --out "$iconset_dir/icon_128x128.png" >/dev/null
  sips -z 256 256   "$png_1024" --out "$iconset_dir/icon_128x128@2x.png" >/dev/null
  sips -z 256 256   "$png_1024" --out "$iconset_dir/icon_256x256.png" >/dev/null
  sips -z 512 512   "$png_1024" --out "$iconset_dir/icon_256x256@2x.png" >/dev/null
  sips -z 512 512   "$png_1024" --out "$iconset_dir/icon_512x512.png" >/dev/null
  sips -z 1024 1024 "$png_1024" --out "$iconset_dir/icon_512x512@2x.png" >/dev/null
  iconutil -c icns "$iconset_dir" -o "$out_icns"
}

build_edition_app() {
  local edition="$1"           # "alpha" or "playground"
  local app_display_name="$2"  # "Agents Swarm Alpha" or "Agents Swarm Playground"
  local exec_name="$3"         # "AgentsSwarmAlpha" or "AgentsSwarmPlayground"
  local bundle_id="$4"         # "ai.hsnlabs.agents-swarm.alpha" or "ai.hsnlabs.agents-swarm.playground"
  local primary_url="$5"       # "http://127.0.0.1:5173" or "http://127.0.0.1:5174"
  local badge_label="$6"       # "🐝 ALPHA (:5173)" or "🧪 PLAYGROUND (:5174)"
  local app_version="$7"
  local custom_bundle_path="${8:-}"
  local skip_dock="${9:-0}"
  local icns_file="$ROOT_DIR/assets/AppIcon-${edition}.icns"
  local app_bundle="${custom_bundle_path:-/Applications/${app_display_name}.app}"

  echo "🔨 Construindo ${app_display_name}.app (${bundle_id} -> ${primary_url})..."
  build_icns "$edition" "$icns_file"
  # Also keep assets/AppIcon.icns synced with Alpha for backward compatibility
  if [[ "$edition" == "alpha" && -f "$icns_file" ]]; then
    cp "$icns_file" "$ROOT_DIR/assets/AppIcon.icns"
  fi

  cat > "$WORK_TMP/${exec_name}.m" << EOF
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

static NSString * const kAppDisplayName = @"${app_display_name}";
static NSString * const kBundleId       = @"${bundle_id}";
static NSString * const kEdition        = @"${edition}";
static NSString * const kUrlPrimary     = @"${primary_url}";
static NSString * const kUrlQR          = @"http://127.0.0.1:3001/qr";

@interface AppDelegate : NSObject <NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate>
@property (strong, nonatomic) NSWindow *window;
@property (strong, nonatomic) WKWebView *webView;
@property (strong, nonatomic) NSString *currentTargetUrl;
@property (assign, nonatomic) BOOL checkingServices;
@end

@implementation AppDelegate

- (void)applicationDidFinishLaunching:(NSNotification *)notification {
    self.currentTargetUrl = kUrlPrimary;
    [self setupMainMenu];
    [self setupWindow];
    [self ensureLocalServicesRunning];
    [self loadTargetUrl:self.currentTargetUrl];
}

- (void)restoreAndFocusWindow {
    if (!self.window) {
        [self setupWindow];
        [self loadTargetUrl:self.currentTargetUrl ?: kUrlPrimary];
    }
    if ([NSApp isHidden]) {
        [NSApp unhide:self];
    }
    if ([self.window isMiniaturized]) {
        [self.window deminiaturize:self];
    }
    if (self.window.frame.size.width < 800 || self.window.frame.size.height < 500) {
        [self.window setFrame:NSMakeRect(0, 0, 1440, 900) display:YES];
        [self.window center];
    }
    if (@available(macOS 14.0, *)) {
        [NSApp activate];
    } else {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
        [NSApp activateIgnoringOtherApps:YES];
#pragma clang diagnostic pop
    }
    [self.window makeKeyAndOrderFront:self];
    [self.window orderFrontRegardless];
}

- (BOOL)applicationShouldHandleReopen:(NSApplication *)theApplication hasVisibleWindows:(BOOL)flag {
    [self restoreAndFocusWindow];
    return YES;
}

- (void)applicationDidBecomeActive:(NSNotification *)notification {
    if (!self.window || (![self.window isVisible] && ![self.window isMiniaturized])) {
        [self restoreAndFocusWindow];
    }
}

- (BOOL)windowShouldClose:(NSWindow *)sender {
    if (sender.styleMask & NSWindowStyleMaskFullScreen) {
        [sender toggleFullScreen:self];
    }
    [sender orderOut:self];
    return NO;
}

- (void)ensureLocalServicesRunning {
    if (self.checkingServices) {
        return;
    }
    self.checkingServices = YES;
    dispatch_async(dispatch_get_global_queue(DISPATCH_QUEUE_PRIORITY_DEFAULT, 0), ^{
        NSURL *url = [NSURL URLWithString:kUrlPrimary];
        NSURLRequest *req = [NSURLRequest requestWithURL:url cachePolicy:NSURLRequestReloadIgnoringLocalCacheData timeoutInterval:1.5];
        dispatch_semaphore_t sem = dispatch_semaphore_create(0);
        __block BOOL online = NO;
        [[[NSURLSession sharedSession] dataTaskWithRequest:req completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
            if (!error && [(NSHTTPURLResponse *)response statusCode] < 500) {
                online = YES;
            }
            dispatch_semaphore_signal(sem);
        }] resume];
        dispatch_semaphore_wait(sem, DISPATCH_TIME_FOREVER);

        if (!online) {
            uid_t uid = getuid();
            NSArray *labels = nil;
            if ([kEdition isEqualToString:@"playground"]) {
                labels = @[
                    @"ai.hsnlabs.agents-swarm.bridge",
                    @"ai.hsnlabs.agents-swarm.playground.backend",
                    @"ai.hsnlabs.agents-swarm.playground.frontend"
                ];
            } else {
                labels = @[
                    @"ai.hsnlabs.agents-swarm.bridge",
                    @"ai.hsnlabs.agents-swarm.backend",
                    @"ai.hsnlabs.agents-swarm.frontend"
                ];
            }
            for (NSString *label in labels) {
                NSTask *task = [[NSTask alloc] init];
                task.launchPath = @"/bin/launchctl";
                task.arguments = @[@"kickstart", @"-k", [NSString stringWithFormat:@"gui/%d/%@", uid, label]];
                @try { [task launch]; [task waitUntilExit]; } @catch (NSException *e) {}
            }
        }
        dispatch_async(dispatch_get_main_queue(), ^{
            self.checkingServices = NO;
        });
    });
}

- (void)setupMainMenu {
    NSMenu *menubar = [[NSMenu alloc] init];
    [NSApp setMainMenu:menubar];

    NSMenuItem *appMenuItem = [[NSMenuItem alloc] init];
    [menubar addItem:appMenuItem];
    NSMenu *appMenu = [[NSMenu alloc] initWithTitle:kAppDisplayName];
    [appMenuItem setSubmenu:appMenu];

    [appMenu addItemWithTitle:@"Abrir no Google Chrome" action:@selector(openInChrome:) keyEquivalent:@"g"];
    [appMenu addItemWithTitle:@"Reiniciar Serviços desta Versão" action:@selector(restartServices:) keyEquivalent:@"R"];
    [appMenu addItem:[NSMenuItem separatorItem]];
    [appMenu addItemWithTitle:[NSString stringWithFormat:@"Ocultar %@", kAppDisplayName] action:@selector(hide:) keyEquivalent:@"h"];
    [appMenu addItem:[NSMenuItem separatorItem]];
    [appMenu addItemWithTitle:[NSString stringWithFormat:@"Sair do %@", kAppDisplayName] action:@selector(terminate:) keyEquivalent:@"q"];

    NSMenuItem *envMenuItem = [[NSMenuItem alloc] init];
    [menubar addItem:envMenuItem];
    NSMenu *envMenu = [[NSMenu alloc] initWithTitle:@"Navegação"];
    [envMenuItem setSubmenu:envMenu];

    [envMenu addItemWithTitle:@"${badge_label}" action:@selector(switchPrimary:) keyEquivalent:@"1"];
    [envMenu addItemWithTitle:@"📱 Painel WhatsApp QR (:3001/qr)" action:@selector(switchQR:) keyEquivalent:@"2"];
    [envMenu addItem:[NSMenuItem separatorItem]];
    [envMenu addItemWithTitle:@"🔄 Recarregar Página" action:@selector(reloadPage:) keyEquivalent:@"r"];

    NSMenuItem *editMenuItem = [[NSMenuItem alloc] init];
    [menubar addItem:editMenuItem];
    NSMenu *editMenu = [[NSMenu alloc] initWithTitle:@"Editar"];
    [editMenuItem setSubmenu:editMenu];

    [editMenu addItemWithTitle:@"Desfazer" action:@selector(undo:) keyEquivalent:@"z"];
    [editMenu addItemWithTitle:@"Refazer" action:@selector(redo:) keyEquivalent:@"Z"];
    [editMenu addItem:[NSMenuItem separatorItem]];
    [editMenu addItemWithTitle:@"Recortar" action:@selector(cut:) keyEquivalent:@"x"];
    [editMenu addItemWithTitle:@"Copiar" action:@selector(copy:) keyEquivalent:@"c"];
    [editMenu addItemWithTitle:@"Colar" action:@selector(paste:) keyEquivalent:@"v"];
    [editMenu addItemWithTitle:@"Selecionar Tudo" action:@selector(selectAll:) keyEquivalent:@"a"];

    NSMenuItem *winMenuItem = [[NSMenuItem alloc] init];
    [menubar addItem:winMenuItem];
    NSMenu *winMenu = [[NSMenu alloc] initWithTitle:@"Janela"];
    [winMenuItem setSubmenu:winMenu];

    [winMenu addItemWithTitle:@"Mostrar Janela Principal" action:@selector(showMainWindow:) keyEquivalent:@"0"];
    [winMenu addItem:[NSMenuItem separatorItem]];
    [winMenu addItemWithTitle:@"Minimizar" action:@selector(performMiniaturize:) keyEquivalent:@"m"];
    [winMenu addItemWithTitle:@"Zoom / Maximizar" action:@selector(performZoom:) keyEquivalent:@""];
    [winMenu addItemWithTitle:@"Fechar Janela" action:@selector(performClose:) keyEquivalent:@"w"];
    [NSApp setWindowsMenu:winMenu];
}

- (void)showMainWindow:(id)sender {
    [self restoreAndFocusWindow];
}

- (void)setupWindow {
    NSRect frame = NSMakeRect(0, 0, 1440, 900);
    NSUInteger style = NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable;
    self.window = [[NSWindow alloc] initWithContentRect:frame styleMask:style backing:NSBackingStoreBuffered defer:NO];
    [self.window setReleasedWhenClosed:NO];
    [self.window setDelegate:self];
    [self.window setCollectionBehavior:NSWindowCollectionBehaviorFullScreenPrimary];
    [self.window setTitle:[NSString stringWithFormat:@"%@ — (%@)", kAppDisplayName, kUrlPrimary]];
    [self.window setMinSize:NSMakeSize(1024, 680)];
    [self.window setAppearance:[NSAppearance appearanceNamed:NSAppearanceNameDarkAqua]];
    [self.window setBackgroundColor:[NSColor colorWithCalibratedRed:0.04 green:0.06 blue:0.09 alpha:1.0]];
    [self.window center];

    NSView *barView = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 440, 28)];
    NSButton *btnPrimary = [self makeBarButton:@"${badge_label}" frame:NSMakeRect(4, 2, 156, 24) action:@selector(switchPrimary:)];
    NSButton *btnQR      = [self makeBarButton:@"📱 QR (:3001)" frame:NSMakeRect(164, 2, 102, 24) action:@selector(switchQR:)];
    NSButton *btnReload  = [self makeBarButton:@"🔄" frame:NSMakeRect(270, 2, 34, 24) action:@selector(reloadPage:)];
    NSButton *btnChrome  = [self makeBarButton:@"🌐 Abrir no Chrome" frame:NSMakeRect(308, 2, 128, 24) action:@selector(openInChrome:)];

    [barView addSubview:btnPrimary];
    [barView addSubview:btnQR];
    [barView addSubview:btnReload];
    [barView addSubview:btnChrome];

    NSTitlebarAccessoryViewController *accessory = [[NSTitlebarAccessoryViewController alloc] init];
    accessory.view = barView;
    accessory.layoutAttribute = NSLayoutAttributeRight;
    [self.window addTitlebarAccessoryViewController:accessory];

    WKWebViewConfiguration *config = [[WKWebViewConfiguration alloc] init];
    [config.preferences setValue:@YES forKey:@"developerExtrasEnabled"];
    self.webView = [[WKWebView alloc] initWithFrame:[[self.window contentView] bounds] configuration:config];
    self.webView.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    self.webView.navigationDelegate = self;
    self.webView.UIDelegate = self;
    [self.webView setValue:@NO forKey:@"drawsBackground"];

    [[self.window contentView] addSubview:self.webView];
    [self.window makeKeyAndOrderFront:nil];
    if (@available(macOS 14.0, *)) {
        [NSApp activate];
    } else {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
        [NSApp activateIgnoringOtherApps:YES];
#pragma clang diagnostic pop
    }
}

- (NSButton *)makeBarButton:(NSString *)title frame:(NSRect)frame action:(SEL)action {
    NSButton *btn = [[NSButton alloc] initWithFrame:frame];
    [btn setTitle:title];
    [btn setBezelStyle:NSBezelStyleRecessed];
    [btn setFont:[NSFont systemFontOfSize:11.5 weight:NSFontWeightMedium]];
    [btn setTarget:self];
    [btn setAction:action];
    return btn;
}

- (void)loadTargetUrl:(NSString *)urlStr {
    self.currentTargetUrl = urlStr;
    [self.window setTitle:[NSString stringWithFormat:@"%@ — %@", kAppDisplayName, urlStr]];
    NSURL *url = [NSURL URLWithString:urlStr];
    NSURLRequest *req = [NSURLRequest requestWithURL:url cachePolicy:NSURLRequestReloadIgnoringLocalCacheData timeoutInterval:10.0];
    [self.webView loadRequest:req];
}

- (void)switchPrimary:(id)sender { [self loadTargetUrl:kUrlPrimary]; }
- (void)switchQR:(id)sender      { [self loadTargetUrl:kUrlQR]; }

- (void)reloadPage:(id)sender {
    [self loadTargetUrl:self.currentTargetUrl];
}

- (void)restartServices:(id)sender {
    [self ensureLocalServicesRunning];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(1.5 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
        [self loadTargetUrl:self.currentTargetUrl];
    });
}

- (void)openInChrome:(id)sender {
    NSString *target = self.currentTargetUrl ?: kUrlPrimary;
    NSTask *task = [[NSTask alloc] init];
    if ([[NSFileManager defaultManager] fileExistsAtPath:@"/Applications/Google Chrome.app"]) {
        task.launchPath = @"/usr/bin/open";
        task.arguments = @[@"-a", @"Google Chrome", target];
    } else {
        task.launchPath = @"/usr/bin/open";
        task.arguments = @[target];
    }
    @try { [task launch]; } @catch (NSException *e) {}
}

- (void)webView:(WKWebView *)webView didFailProvisionalNavigation:(WKNavigation *)navigation withError:(NSError *)error {
    [self ensureLocalServicesRunning];
    NSString *target = self.currentTargetUrl ?: kUrlPrimary;
    NSString *html = [NSString stringWithFormat:
        @"<!doctype html><html><head><meta charset='utf-8'>"
        @"<style>body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0B0F17;color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,sans-serif;text-align:center}"
        @".card{max-width:520px;padding:36px;border-radius:18px;background:#111827;border:1px solid rgba(56,189,248,0.25);box-shadow:0 20px 50px rgba(0,0,0,0.5)}"
        @"h1{font-size:22px;margin:0 0 12px;color:#38BDF8}p{font-size:14px;line-height:1.6;color:#94A3B8;margin:0 0 20px}"
        @"code{background:#1E293B;padding:3px 8px;border-radius:6px;color:#E2E8F0;font-size:13px}"
        @"button{background:#0284C7;color:#fff;border:none;padding:10px 20px;border-radius:10px;font-weight:600;cursor:pointer;font-size:14px}</style>"
        @"<script>setTimeout(function(){ window.location.href='%@'; }, 2000);</script>"
        @"</head><body><div class='card'>"
        @"<h1>%@</h1>"
        @"<p>Verificando ou iniciando o servidor isolado em <code>%@</code>.<br/>A página atualizará automaticamente em instantes.</p>"
        @"<button onclick=\"window.location.href='%@'\">Tentar Agora</button>"
        @"</div></body></html>",
        target, kAppDisplayName, target, target];
    [self.webView loadHTMLString:html baseURL:nil];
}

- (WKWebView *)webView:(WKWebView *)webView createWebViewWithConfiguration:(WKWebViewConfiguration *)configuration forNavigationAction:(WKNavigationAction *)navigationAction windowFeatures:(WKWindowFeatures *)windowFeatures {
    if (!navigationAction.targetFrame.isMainFrame && navigationAction.request.URL) {
        [[NSWorkspace sharedWorkspace] openURL:navigationAction.request.URL];
    }
    return nil;
}

- (void)webView:(WKWebView *)webView runJavaScriptAlertPanelWithMessage:(NSString *)message initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(void))completionHandler {
    NSAlert *alert = [[NSAlert alloc] init];
    [alert setMessageText:kAppDisplayName];
    [alert setInformativeText:message ?: @""];
    [alert addButtonWithTitle:@"OK"];
    [alert runModal];
    completionHandler();
}

- (void)webView:(WKWebView *)webView runJavaScriptConfirmPanelWithMessage:(NSString *)message initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(BOOL))completionHandler {
    NSAlert *alert = [[NSAlert alloc] init];
    [alert setMessageText:kAppDisplayName];
    [alert setInformativeText:message ?: @""];
    [alert addButtonWithTitle:@"Confirmar"];
    [alert addButtonWithTitle:@"Cancelar"];
    NSModalResponse resp = [alert runModal];
    completionHandler(resp == NSAlertFirstButtonReturn);
}

@end

int main(int argc, const char * argv[]) {
    @autoreleasepool {
        NSArray<NSRunningApplication *> *running = [NSRunningApplication runningApplicationsWithBundleIdentifier:kBundleId];
        pid_t currentPid = [[NSProcessInfo processInfo] processIdentifier];
        for (NSRunningApplication *inst in running) {
            if (inst.processIdentifier != currentPid) {
                [inst unhide];
                [inst activateWithOptions:NSApplicationActivateAllWindows];
                return 0;
            }
        }
        NSApplication *app = [NSApplication sharedApplication];
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        AppDelegate *delegate = [[AppDelegate alloc] init];
        [app setDelegate:delegate];
        [app run];
    }
    return 0;
}
EOF

  if pgrep -x "$exec_name" >/dev/null 2>&1; then
    killall "$exec_name" 2>/dev/null || true
    sleep 0.2
  fi

  rm -rf "$app_bundle"
  mkdir -p "$app_bundle/Contents/MacOS"
  mkdir -p "$app_bundle/Contents/Resources"

  /usr/bin/clang -O2 -fobjc-arc -framework Cocoa -framework WebKit \
    "$WORK_TMP/${exec_name}.m" \
    -o "$app_bundle/Contents/MacOS/${exec_name}"

  if [[ -f "$icns_file" ]]; then
    cp "$icns_file" "$app_bundle/Contents/Resources/AppIcon.icns"
  fi

  cat > "$app_bundle/Contents/Info.plist" << EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>pt-BR</string>
  <key>CFBundleDisplayName</key>
  <string>${app_display_name}</string>
  <key>CFBundleExecutable</key>
  <string>${exec_name}</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon.icns</string>
  <key>CFBundleIdentifier</key>
  <string>${bundle_id}</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>${app_display_name}</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>${app_version}</string>
  <key>CFBundleVersion</key>
  <string>${app_version}</string>
  <key>LSApplicationCategoryType</key>
  <string>public.app-category.developer-tools</string>
  <key>LSMinimumSystemVersion</key>
  <string>12.0</string>
  <key>LSMultipleInstancesProhibited</key>
  <true/>
  <key>NSPrincipalClass</key>
  <string>NSApplication</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsArbitraryLoads</key>
    <true/>
    <key>NSAllowsLocalNetworking</key>
    <true/>
  </dict>
</dict>
</plist>
EOF

  echo -n "APPL????" > "$app_bundle/Contents/PkgInfo"
  /usr/bin/plutil -lint "$app_bundle/Contents/Info.plist" >/dev/null
  /usr/bin/xattr -cr "$app_bundle" 2>/dev/null || true
  /usr/bin/codesign --force --deep --sign - "$app_bundle" 2>/dev/null || true
  touch "$app_bundle"

  if [[ "$skip_dock" != "1" ]]; then
    LSREGISTER="/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"
    if [[ -x "$LSREGISTER" ]]; then
      "$LSREGISTER" -f "$app_bundle" 2>/dev/null || true
    fi

    local encoded_name="${app_display_name// /%20}.app"
    if ! defaults read com.apple.dock persistent-apps 2>/dev/null | grep -q "$encoded_name"; then
      defaults write com.apple.dock persistent-apps -array-add \
        "<dict><key>tile-data</key><dict><key>file-data</key><dict><key>_CFURLString</key><string>file:///Applications/${encoded_name}/</string><key>_CFURLStringType</key><integer>15</integer></dict></dict></dict>"
      echo "✅ Ícone do ${app_display_name} adicionado ao Dock!"
    fi
  fi

  echo "✅ ${app_display_name}.app instalado em: $app_bundle"
}

CUR_VER="$(tr -d '[:space:]' < "$ROOT_DIR/VERSION" 2>/dev/null || echo "2.0.0-alpha.1")"

if [[ "$TARGET_EDITION" == *.app ]]; then
  build_edition_app \
    "alpha" \
    "Agents Swarm Alpha" \
    "AgentsSwarm" \
    "ai.hsnlabs.agents-swarm.alpha" \
    "http://127.0.0.1:5173" \
    "🐝 ALPHA (:5173)" \
    "$CUR_VER" \
    "$TARGET_EDITION" \
    "1"
  exit 0
fi

# Remove legacy single "/Applications/Agents Swarm.app" if present so only Alpha and Playground remain
if [[ -d "/Applications/Agents Swarm.app" ]]; then
  killall "AgentsSwarm" 2>/dev/null || true
  rm -rf "/Applications/Agents Swarm.app" 2>/dev/null || true
fi

if [[ "$TARGET_EDITION" == "alpha" || "$TARGET_EDITION" == "both" ]]; then
  build_edition_app \
    "alpha" \
    "Agents Swarm Alpha" \
    "AgentsSwarmAlpha" \
    "ai.hsnlabs.agents-swarm.alpha" \
    "http://127.0.0.1:5173" \
    "🐝 ALPHA (:5173)" \
    "$CUR_VER"
fi

if [[ "$TARGET_EDITION" == "playground" || "$TARGET_EDITION" == "both" ]]; then
  build_edition_app \
    "playground" \
    "Agents Swarm Playground" \
    "AgentsSwarmPlayground" \
    "ai.hsnlabs.agents-swarm.playground" \
    "http://127.0.0.1:5174" \
    "🧪 PLAYGROUND (:5174)" \
    "1.19.0-playground.1"
fi

killall Dock 2>/dev/null || true
