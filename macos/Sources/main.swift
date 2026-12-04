import AppKit

// Entry point: a classic AppKit lifecycle hosting the shared web UI
// (alphaTab) in a WKWebView, with native menus, windows and services.
MainActor.assumeIsolated {
    let app = NSApplication.shared
    let delegate = AppDelegate()
    app.delegate = delegate
    app.setActivationPolicy(.regular)
    withExtendedLifetime(delegate) { app.run() }
}
