#!/usr/bin/env bash
# ==============================================================================
# Agents Swarm — Instalador do Aplicativo Nativo macOS + Ícone no Dock
#
# Cria "/Applications/Agents Swarm.app" com:
# 1. Ícone oficial Origami Bee no formato squircle do macOS (AppIcon.icns)
# 2. Janela nativa macOS (WKWebView) + Barra de Topo com atalhos para:
#    - 🐝 Produção 24/7 (http://127.0.0.1:5173)
#    - 🧪 Ambiente Dev (http://127.0.0.1:5174)
#    - 📱 Painel QR WhatsApp (http://127.0.0.1:3001/qr)
#    - 🌐 Abrir diretamente no Google Chrome
# 3. Auto-start inteligente dos serviços locais caso estejam parados
# 4. Fixação automática na barra de aplicativos (Dock) do macOS
# ==============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_NAME="Agents Swarm"
APP_BUNDLE="${1:-/Applications/${APP_NAME}.app}"
ICON_SRC="$ROOT_DIR/frontend/public/brand/symbol-bee-square.png"
ICNS_PATH="$ROOT_DIR/assets/AppIcon.icns"

echo "🐝 [Agents Swarm] Construindo aplicativo nativo para o macOS..."

WORK_TMP="$(mktemp -d /tmp/agents_swarm_app_build.XXXXXX)"
trap 'rm -rf "$WORK_TMP"' EXIT

# 1. Gerar AppIcon.icns no formato Squircle oficial do macOS se necessário
if [[ ! -f "$ICNS_PATH" && -f "$ICON_SRC" ]]; then
  cat > "$WORK_TMP/make_squircle.m" << 'EOF'
#import <AppKit/AppKit.h>

int main(int argc, const char * argv[]) {
    @autoreleasepool {
        if (argc < 3) return 1;
        NSString *inPath = [NSString stringWithUTF8String:argv[1]];
        NSString *outPath = [NSString stringWithUTF8String:argv[2]];
        NSImage *src = [[NSImage alloc] initWithContentsOfFile:inPath];
        if (!src) return 2;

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

        [NSGraphicsContext saveGraphicsState];
        NSShadow *shadow = [[NSShadow alloc] init];
        [shadow setShadowOffset:NSMakeSize(0, -12)];
        [shadow setShadowBlurRadius:28.0];
        [shadow setShadowColor:[[NSColor blackColor] colorWithAlphaComponent:0.28]];
        [shadow set];
        [[NSColor colorWithCalibratedRed:0.23 green:0.65 blue:1.0 alpha:1.0] setFill];
        [path fill];
        [NSGraphicsContext restoreGraphicsState];

        [NSGraphicsContext saveGraphicsState];
        [path addClip];
        [src drawInRect:iconRect fromRect:NSZeroRect operation:NSCompositingOperationSourceOver fraction:1.0];
        [NSGraphicsContext restoreGraphicsState];

        [[[NSColor whiteColor] colorWithAlphaComponent:0.22] setStroke];
        [path setLineWidth:3.0];
        [path stroke];

        [NSGraphicsContext restoreGraphicsState];

        NSData *pngData = [rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
        [pngData writeToFile:outPath atomically:YES];
    }
    return 0;
}
EOF
  /usr/bin/clang -framework AppKit "$WORK_TMP/make_squircle.m" -o "$WORK_TMP/make_squircle"
  "$WORK_TMP/make_squircle" "$ICON_SRC" "$WORK_TMP/squircle_1024.png"
  ICONSET_DIR="$WORK_TMP/AgentsSwarm.iconset"
  mkdir -p "$ICONSET_DIR"
  sips -z 16 16     "$WORK_TMP/squircle_1024.png" --out "$ICONSET_DIR/icon_16x16.png" >/dev/null
  sips -z 32 32     "$WORK_TMP/squircle_1024.png" --out "$ICONSET_DIR/icon_16x16@2x.png" >/dev/null
  sips -z 32 32     "$WORK_TMP/squircle_1024.png" --out "$ICONSET_DIR/icon_32x32.png" >/dev/null
  sips -z 64 64     "$WORK_TMP/squircle_1024.png" --out "$ICONSET_DIR/icon_32x32@2x.png" >/dev/null
  sips -z 128 128   "$WORK_TMP/squircle_1024.png" --out "$ICONSET_DIR/icon_128x128.png" >/dev/null
  sips -z 256 256   "$WORK_TMP/squircle_1024.png" --out "$ICONSET_DIR/icon_128x128@2x.png" >/dev/null
  sips -z 256 256   "$WORK_TMP/squircle_1024.png" --out "$ICONSET_DIR/icon_256x256.png" >/dev/null
  sips -z 512 512   "$WORK_TMP/squircle_1024.png" --out "$ICONSET_DIR/icon_256x256@2x.png" >/dev/null
  sips -z 512 512   "$WORK_TMP/squircle_1024.png" --out "$ICONSET_DIR/icon_512x512.png" >/dev/null
  sips -z 1024 1024 "$WORK_TMP/squircle_1024.png" --out "$ICONSET_DIR/icon_512x512@2x.png" >/dev/null
  iconutil -c icns "$ICONSET_DIR" -o "$ICNS_PATH"
fi

# 2. Compilar binário nativo macOS (Cocoa + WebKit)
cat > "$WORK_TMP/AgentsSwarmApp.m" << 'EOF'
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

static NSString * const kUrlStable = @"http://127.0.0.1:5173";
static NSString * const kUrlDev    = @"http://127.0.0.1:5174";
static NSString * const kUrlQR     = @"http://127.0.0.1:3001/qr";

@interface AppDelegate : NSObject <NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate>
@property (strong, nonatomic) NSWindow *window;
@property (strong, nonatomic) WKWebView *webView;
@property (strong, nonatomic) NSString *currentTargetUrl;
@property (assign, nonatomic) BOOL checkingServices;
@end

@implementation AppDelegate

- (void)applicationDidFinishLaunching:(NSNotification *)notification {
    self.currentTargetUrl = kUrlStable;
    [self setupMainMenu];
    [self setupWindow];
    [self ensureLocalServicesRunning];
    [self loadTargetUrl:self.currentTargetUrl];
}

- (void)restoreAndFocusWindow {
    if (!self.window) {
        [self setupWindow];
        [self loadTargetUrl:self.currentTargetUrl ?: kUrlStable];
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
        NSURL *url = [NSURL URLWithString:kUrlStable];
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
            NSArray *labels = @[
                @"ai.hsnlabs.agents-swarm.bridge",
                @"ai.hsnlabs.agents-swarm.backend",
                @"ai.hsnlabs.agents-swarm.frontend"
            ];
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

    // App Menu
    NSMenuItem *appMenuItem = [[NSMenuItem alloc] init];
    [menubar addItem:appMenuItem];
    NSMenu *appMenu = [[NSMenu alloc] initWithTitle:@"Agents Swarm"];
    [appMenuItem setSubmenu:appMenu];

    [appMenu addItemWithTitle:@"Abrir no Google Chrome" action:@selector(openInChrome:) keyEquivalent:@"g"];
    [appMenu addItemWithTitle:@"Reiniciar Serviços Locais (24/7)" action:@selector(restartServices:) keyEquivalent:@"R"];
    [appMenu addItem:[NSMenuItem separatorItem]];
    [appMenu addItemWithTitle:@"Ocultar Agents Swarm" action:@selector(hide:) keyEquivalent:@"h"];
    [appMenu addItem:[NSMenuItem separatorItem]];
    [appMenu addItemWithTitle:@"Sair do Agents Swarm" action:@selector(terminate:) keyEquivalent:@"q"];

    // Ambiente Menu
    NSMenuItem *envMenuItem = [[NSMenuItem alloc] init];
    [menubar addItem:envMenuItem];
    NSMenu *envMenu = [[NSMenu alloc] initWithTitle:@"Ambiente"];
    [envMenuItem setSubmenu:envMenu];

    [envMenu addItemWithTitle:@"🐝 Painel Principal 24/7 (:5173)" action:@selector(switchStable:) keyEquivalent:@"1"];
    [envMenu addItemWithTitle:@"🧪 Ambiente de Testes / Dev (:5174)" action:@selector(switchDev:) keyEquivalent:@"2"];
    [envMenu addItemWithTitle:@"📱 Painel WhatsApp QR Direto (:3001/qr)" action:@selector(switchQR:) keyEquivalent:@"3"];
    [envMenu addItem:[NSMenuItem separatorItem]];
    [envMenu addItemWithTitle:@"🔄 Recarregar Página" action:@selector(reloadPage:) keyEquivalent:@"r"];

    // Edit Menu (essential for Cmd+C / Cmd+V / Cmd+A inside WKWebView)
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

    // Window Menu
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
    [self.window setTitle:@"Agents Swarm — Colmeia 24/7 (127.0.0.1:5173)"];
    [self.window setMinSize:NSMakeSize(1024, 680)];
    [self.window setAppearance:[NSAppearance appearanceNamed:NSAppearanceNameDarkAqua]];
    [self.window setBackgroundColor:[NSColor colorWithCalibratedRed:0.04 green:0.06 blue:0.09 alpha:1.0]];
    [self.window center];

    // Titlebar Accessory with Quick Buttons
    NSView *barView = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 520, 28)];
    NSButton *btnStable = [self makeBarButton:@"🐝 Principal (:5173)" frame:NSMakeRect(4, 2, 132, 24) action:@selector(switchStable:)];
    NSButton *btnDev    = [self makeBarButton:@"🧪 Dev (:5174)" frame:NSMakeRect(140, 2, 102, 24) action:@selector(switchDev:)];
    NSButton *btnQR     = [self makeBarButton:@"📱 QR (:3001)" frame:NSMakeRect(246, 2, 100, 24) action:@selector(switchQR:)];
    NSButton *btnReload = [self makeBarButton:@"🔄" frame:NSMakeRect(350, 2, 34, 24) action:@selector(reloadPage:)];
    NSButton *btnChrome = [self makeBarButton:@"🌐 Abrir no Chrome" frame:NSMakeRect(388, 2, 128, 24) action:@selector(openInChrome:)];

    [barView addSubview:btnStable];
    [barView addSubview:btnDev];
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
    [self.window setTitle:[NSString stringWithFormat:@"Agents Swarm — %@", urlStr]];
    NSURL *url = [NSURL URLWithString:urlStr];
    NSURLRequest *req = [NSURLRequest requestWithURL:url cachePolicy:NSURLRequestReloadIgnoringLocalCacheData timeoutInterval:10.0];
    [self.webView loadRequest:req];
}

- (void)switchStable:(id)sender { [self loadTargetUrl:kUrlStable]; }
- (void)switchDev:(id)sender    { [self loadTargetUrl:kUrlDev]; }
- (void)switchQR:(id)sender     { [self loadTargetUrl:kUrlQR]; }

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
    NSString *target = self.currentTargetUrl ?: kUrlStable;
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
    NSString *target = self.currentTargetUrl ?: kUrlStable;
    NSString *html = [NSString stringWithFormat:
        @"<!doctype html><html><head><meta charset='utf-8'>"
        @"<style>body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0B0F17;color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,sans-serif;text-align:center}"
        @".card{max-width:520px;padding:36px;border-radius:18px;background:#111827;border:1px solid rgba(56,189,248,0.25);box-shadow:0 20px 50px rgba(0,0,0,0.5)}"
        @"h1{font-size:22px;margin:0 0 12px;color:#38BDF8}p{font-size:14px;line-height:1.6;color:#94A3B8;margin:0 0 20px}"
        @"code{background:#1E293B;padding:3px 8px;border-radius:6px;color:#E2E8F0;font-size:13px}"
        @"button{background:#0284C7;color:#fff;border:none;padding:10px 20px;border-radius:10px;font-weight:600;cursor:pointer;font-size:14px}</style>"
        @"<script>setTimeout(function(){ window.location.href='%@'; }, 2000);</script>"
        @"</head><body><div class='card'>"
        @"<h1>🐝 Conectando ao Agents Swarm...</h1>"
        @"<p>Verificando ou iniciando o servidor em <code>%@</code>.<br/>A página atualizará automaticamente em instantes.</p>"
        @"<button onclick=\"window.location.href='%@'\">Tentar Agora</button>"
        @"</div></body></html>",
        target, target, target];
    [self.webView loadHTMLString:html baseURL:nil];
}

// WKUIDelegate for window.alert / window.confirm / target="_blank"
- (WKWebView *)webView:(WKWebView *)webView createWebViewWithConfiguration:(WKWebViewConfiguration *)configuration forNavigationAction:(WKNavigationAction *)navigationAction windowFeatures:(WKWindowFeatures *)windowFeatures {
    if (!navigationAction.targetFrame.isMainFrame && navigationAction.request.URL) {
        [[NSWorkspace sharedWorkspace] openURL:navigationAction.request.URL];
    }
    return nil;
}

- (void)webView:(WKWebView *)webView runJavaScriptAlertPanelWithMessage:(NSString *)message initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(void))completionHandler {
    NSAlert *alert = [[NSAlert alloc] init];
    [alert setMessageText:@"Agents Swarm"];
    [alert setInformativeText:message ?: @""];
    [alert addButtonWithTitle:@"OK"];
    [alert runModal];
    completionHandler();
}

- (void)webView:(WKWebView *)webView runJavaScriptConfirmPanelWithMessage:(NSString *)message initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(BOOL))completionHandler {
    NSAlert *alert = [[NSAlert alloc] init];
    [alert setMessageText:@"Agents Swarm"];
    [alert setInformativeText:message ?: @""];
    [alert addButtonWithTitle:@"Confirmar"];
    [alert addButtonWithTitle:@"Cancelar"];
    NSModalResponse resp = [alert runModal];
    completionHandler(resp == NSAlertFirstButtonReturn);
}

@end

int main(int argc, const char * argv[]) {
    @autoreleasepool {
        NSArray<NSRunningApplication *> *running = [NSRunningApplication runningApplicationsWithBundleIdentifier:@"ai.hsnlabs.agents-swarm.desktop"];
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

# 3. Montar estrutura do Bundle .app
WAS_RUNNING=0
if pgrep -x "AgentsSwarm" >/dev/null 2>&1; then
  WAS_RUNNING=1
  killall "AgentsSwarm" 2>/dev/null || true
  sleep 0.3
fi

rm -rf "$APP_BUNDLE"
mkdir -p "$APP_BUNDLE/Contents/MacOS"
mkdir -p "$APP_BUNDLE/Contents/Resources"

/usr/bin/clang -O2 -fobjc-arc -framework Cocoa -framework WebKit \
  "$WORK_TMP/AgentsSwarmApp.m" \
  -o "$APP_BUNDLE/Contents/MacOS/AgentsSwarm"

if [[ -f "$ICNS_PATH" ]]; then
  cp "$ICNS_PATH" "$APP_BUNDLE/Contents/Resources/AppIcon.icns"
fi

APP_VERSION="$(tr -d '[:space:]' < "$ROOT_DIR/VERSION" 2>/dev/null || echo "1.1.0")"

cat > "$APP_BUNDLE/Contents/Info.plist" << EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>pt-BR</string>
  <key>CFBundleDisplayName</key>
  <string>Agents Swarm</string>
  <key>CFBundleExecutable</key>
  <string>AgentsSwarm</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon.icns</string>
  <key>CFBundleIdentifier</key>
  <string>ai.hsnlabs.agents-swarm.desktop</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>Agents Swarm</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>${APP_VERSION}</string>
  <key>CFBundleVersion</key>
  <string>${APP_VERSION}</string>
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

echo -n "APPL????" > "$APP_BUNDLE/Contents/PkgInfo"

# Validar Info.plist antes de assinar
/usr/bin/plutil -lint "$APP_BUNDLE/Contents/Info.plist" >/dev/null

# Remover atributos estendidos/quarentena e aplicar assinatura ad-hoc para o macOS aceitar sem bloqueio
/usr/bin/xattr -cr "$APP_BUNDLE" 2>/dev/null || true
/usr/bin/codesign --force --deep --sign - "$APP_BUNDLE" 2>/dev/null || true
touch "$APP_BUNDLE"

# Atualizar registro no LaunchServices para limpar cache de ícone/estado no Finder e Dock
LSREGISTER="/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"
if [[ -x "$LSREGISTER" ]]; then
  "$LSREGISTER" -f "$APP_BUNDLE" 2>/dev/null || true
fi

echo "✅ Aplicativo criado em: $APP_BUNDLE"

if [[ "$WAS_RUNNING" -eq 1 && "$APP_BUNDLE" == "/Applications/Agents Swarm.app" ]]; then
  open -a "$APP_BUNDLE" 2>/dev/null || true
  echo "🔄 Instância aberta do Agents Swarm atualizada e reiniciada com sucesso."
fi

# 4. Se instalado em /Applications, adicionar ao Dock do macOS caso ainda não esteja lá e atualizar o cache visual do Dock
if [[ "$APP_BUNDLE" == "/Applications/Agents Swarm.app" ]]; then
  if ! defaults read com.apple.dock persistent-apps 2>/dev/null | grep -q "Agents%20Swarm.app"; then
    defaults write com.apple.dock persistent-apps -array-add \
      "<dict><key>tile-data</key><dict><key>file-data</key><dict><key>_CFURLString</key><string>file:///Applications/Agents%20Swarm.app/</string><key>_CFURLStringType</key><integer>15</integer></dict></dict></dict>"
    echo "✅ Ícone do Agents Swarm adicionado automaticamente à sua barra de aplicativos (Dock)!"
  else
    echo "ℹ️  O ícone do Agents Swarm já está presente na sua barra de aplicativos (Dock)."
  fi
  killall Dock 2>/dev/null || true
fi
