import Cocoa
import WebKit
import Network

class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    var window: NSWindow!
    var webView: WKWebView!
    var serverProcess: Process?
    var port: UInt16 = 3456
    var statusLabel: NSTextField!

    func applicationDidFinishLaunching(_ notification: Notification) {
        setupMenu()
        setupWindow()
        port = findAvailablePort(startingAt: 3456)
        startBackendServer(port: port)
        waitForServerAndLoad(port: port, attempts: 0)
    }

    func applicationWillTerminate(_ notification: Notification) {
        if let proc = serverProcess, proc.isRunning {
            proc.terminate()
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return true
    }

    private func setupMenu() {
        let mainMenu = NSMenu()
        let appMenuItem = NSMenuItem()
        mainMenu.addItem(appMenuItem)

        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "About Atelier Agency OS", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Reload", action: #selector(reloadPage), keyEquivalent: "r")
        appMenu.addItem(withTitle: "Open Public Booking Page", action: #selector(openPublicBooking), keyEquivalent: "b")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Quit Atelier Agency OS", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appMenuItem.submenu = appMenu

        // Edit menu so Cmd+C / Cmd+V / Cmd+A work in WebView inputs
        let editMenuItem = NSMenuItem()
        mainMenu.addItem(editMenuItem)
        let editMenu = NSMenu(title: "Edit")
        editMenu.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editMenuItem.submenu = editMenu

        NSApp.mainMenu = mainMenu
    }

    private func setupWindow() {
        let rect = NSRect(x: 0, y: 0, width: 1320, height: 840)
        window = NSWindow(
            contentRect: rect,
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered,
            defer: false
        )
        window.center()
        window.title = "Atelier"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.isMovableByWindowBackground = true
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = NSColor(red: 0.086, green: 0.086, blue: 0.094, alpha: 1.0)
        window.minSize = NSSize(width: 960, height: 640)

        let config = WKWebViewConfiguration()
        config.preferences.setValue(true, forKey: "developerExtrasEnabled")

        webView = WKWebView(frame: rect, configuration: config)
        webView.autoresizingMask = [.width, .height]
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.setValue(false, forKey: "drawsBackground")

        statusLabel = NSTextField(labelWithString: "Starting workspace...")
        statusLabel.font = NSFont.systemFont(ofSize: 13, weight: .regular)
        statusLabel.textColor = .secondaryLabelColor
        statusLabel.alignment = .center
        statusLabel.frame = NSRect(x: 0, y: rect.height / 2 - 12, width: rect.width, height: 24)
        statusLabel.autoresizingMask = [.width, .minYMargin, .maxYMargin]

        let container = NSVisualEffectView(frame: rect)
        container.material = .sidebar
        container.blendingMode = .behindWindow
        container.state = .active
        container.autoresizingMask = [.width, .height]
        container.addSubview(webView)
        container.addSubview(statusLabel)
        window.contentView = container
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    @objc private func reloadPage() {
        webView.reload()
    }

    @objc private func openPublicBooking() {
        if let url = URL(string: "http://127.0.0.1:\(port)/book") {
            NSWorkspace.shared.open(url)
        }
    }

    private func findAvailablePort(startingAt start: UInt16) -> UInt16 {
        for candidate in start..<(start + 50) {
            let sock = socket(AF_INET, SOCK_STREAM, 0)
            if sock < 0 { continue }
            var addr = sockaddr_in()
            addr.sin_family = sa_family_t(AF_INET)
            addr.sin_port = candidate.bigEndian
            addr.sin_addr.s_addr = inet_addr("127.0.0.1")
            let bindResult = withUnsafePointer(to: &addr) {
                $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                    Darwin.bind(sock, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
                }
            }
            close(sock)
            if bindResult == 0 {
                return candidate
            }
        }
        return start
    }

    private func startBackendServer(port: UInt16) {
        guard let resourcePath = Bundle.main.resourcePath else { return }
        let nodePath = "\(resourcePath)/node"
        let serverDir = "\(resourcePath)/server"
        let serverJs = "\(serverDir)/server.js"

        // Persist SQLite DB in ~/Library/Application Support/AtelierAgencyOS/agency.db
        let appSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        let dataDir = appSupport.appendingPathComponent("AtelierAgencyOS", isDirectory: true)
        try? FileManager.default.createDirectory(at: dataDir, withIntermediateDirectories: true)
        let dbPath = dataDir.appendingPathComponent("agency.db").path

        let proc = Process()
        proc.executableURL = URL(fileURLWithPath: nodePath)
        proc.arguments = [serverJs]
        proc.currentDirectoryURL = URL(fileURLWithPath: serverDir)

        var env = ProcessInfo.processInfo.environment
        env["PORT"] = "\(port)"
        env["HOSTNAME"] = "127.0.0.1"
        env["NODE_ENV"] = "production"
        env["DATABASE_PATH"] = dbPath
        env["NEXT_PUBLIC_APP_URL"] = "http://127.0.0.1:\(port)"
        proc.environment = env

        let logUrl = dataDir.appendingPathComponent("server.log")
        FileManager.default.createFile(atPath: logUrl.path, contents: nil)
        if let fh = try? FileHandle(forWritingTo: logUrl) {
            proc.standardOutput = fh
            proc.standardError = fh
        }

        do {
            try proc.run()
            self.serverProcess = proc
        } catch {
            DispatchQueue.main.async {
                self.statusLabel.stringValue = "Failed to start backend: \(error.localizedDescription)"
            }
        }
    }

    private func waitForServerAndLoad(port: UInt16, attempts: Int) {
        if attempts > 40 {
            DispatchQueue.main.async {
                self.statusLabel.stringValue = "Server timed out. Check ~/Library/Application Support/AtelierAgencyOS/server.log"
            }
            return
        }

        guard let url = URL(string: "http://127.0.0.1:\(port)/api/public/booking-config") else { return }
        var req = URLRequest(url: url)
        req.timeoutInterval = 1.0

        URLSession.shared.dataTask(with: req) { _, response, _ in
            if let http = response as? HTTPURLResponse, http.statusCode == 200 {
                DispatchQueue.main.async {
                    self.statusLabel.isHidden = true
                    self.webView.load(URLRequest(url: URL(string: "http://127.0.0.1:\(port)/")!))
                }
            } else {
                DispatchQueue.global().asyncAfter(deadline: .now() + 0.25) {
                    self.waitForServerAndLoad(port: port, attempts: attempts + 1)
                }
            }
        }.resume()
    }

    // Handle target="_blank" links
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url {
            if url.host == "127.0.0.1" || url.host == "localhost" {
                webView.load(navigationAction.request)
            } else {
                NSWorkspace.shared.open(url)
            }
        }
        return nil
    }

    // Handle JS alert() and confirm()
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = NSAlert()
        alert.messageText = "Atelier Agency OS"
        alert.informativeText = message
        alert.addButton(withTitle: "OK")
        alert.runModal()
        completionHandler()
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = "Confirm"
        alert.informativeText = message
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        let response = alert.runModal()
        completionHandler(response == .alertFirstButtonReturn)
    }

    // Handle .ics and .csv downloads
    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if !navigationResponse.canShowMIMEType {
            decisionHandler(.download)
            return
        }
        if let http = navigationResponse.response as? HTTPURLResponse,
           let disp = http.allHeaderFields["Content-Disposition"] as? String,
           disp.contains("attachment") {
            decisionHandler(.download)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let downloadsDir = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first!
        let dest = downloadsDir.appendingPathComponent(suggestedFilename)
        try? FileManager.default.removeItem(at: dest)
        completionHandler(dest)
    }

    func downloadDidFinish(_ download: WKDownload) {
        let downloadsDir = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first!
        NSWorkspace.shared.open(downloadsDir)
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
