import Cocoa
import WebKit
import UserNotifications

final class LocalSchemeHandler: NSObject, WKURLSchemeHandler {
    private let wwwRoot: URL

    init(wwwRoot: URL) {
        self.wwwRoot = wwwRoot
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else { return }
        var relPath = url.path
        if relPath.isEmpty || relPath == "/" { relPath = "/index.html" }
        let clean = relPath.hasPrefix("/") ? String(relPath.dropFirst()) : relPath
        let fileURL = wwwRoot.appendingPathComponent(clean)

        let data: Data
        let targetURL: URL
        if let d = try? Data(contentsOf: fileURL) {
            data = d
            targetURL = fileURL
        } else if let fallback = try? Data(contentsOf: wwwRoot.appendingPathComponent("index.html")) {
            data = fallback
            targetURL = wwwRoot.appendingPathComponent("index.html")
        } else {
            urlSchemeTask.didFailWithError(NSError(domain: "Atelier", code: 404))
            return
        }

        let mime: String
        switch targetURL.pathExtension.lowercased() {
        case "html": mime = "text/html; charset=utf-8"
        case "js": mime = "application/javascript; charset=utf-8"
        case "css": mime = "text/css; charset=utf-8"
        case "svg": mime = "image/svg+xml"
        case "png": mime = "image/png"
        case "json": mime = "application/json"
        default: mime = "application/octet-stream"
        }

        let response = HTTPURLResponse(
            url: url,
            statusCode: 200,
            httpVersion: "HTTP/1.1",
            headerFields: [
                "Content-Type": mime,
                "Content-Length": "\(data.count)",
                "Access-Control-Allow-Origin": "*",
            ]
        )!
        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}
}

final class NotificationBridge: NSObject, WKScriptMessageHandler {
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any] else { return }
        let action = body["action"] as? String ?? "sync"
        let center = UNUserNotificationCenter.current()

        if action == "test" {
            center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
                guard granted else { return }
                let content = UNMutableNotificationContent()
                content.title = "Folio"
                content.body = "Notificaciones activas en tu Centro de Notificaciones."
                content.sound = .default
                let trigger = UNTimeIntervalNotificationTrigger(timeInterval: 2, repeats: false)
                let req = UNNotificationRequest(identifier: "folio_test_\(Date().timeIntervalSince1970)", content: content, trigger: trigger)
                center.add(req)
            }
            return
        }

        let enabled = body["enabled"] as? Bool ?? false
        let minutesBefore = body["minutesBefore"] as? Int ?? 15
        let meetings = body["meetings"] as? [[String: Any]] ?? []

        center.getPendingNotificationRequests { requests in
            let ids = requests.map(\.identifier).filter { $0.hasPrefix("atelier_meeting_") || $0.hasPrefix("folio_meeting_") }
            center.removePendingNotificationRequests(withIdentifiers: ids)

            guard enabled else { return }

            center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
                guard granted else { return }
                let iso = ISO8601DateFormatter()
                iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
                let isoBasic = ISO8601DateFormatter()

                for m in meetings {
                    guard let id = m["id"] as? String,
                          let title = m["title"] as? String,
                          let startStr = m["start_time"] as? String,
                          let startDate = iso.date(from: startStr) ?? isoBasic.date(from: startStr) else { continue }

                    let fireDate = startDate.addingTimeInterval(TimeInterval(-minutesBefore * 60))
                    let interval = fireDate.timeIntervalSinceNow
                    if interval <= 3 { continue }

                    let content = UNMutableNotificationContent()
                    content.title = "Folio · Recordatorio"
                    content.body = "\(title) empieza en \(minutesBefore) min"
                    content.sound = .default

                    let trigger = UNTimeIntervalNotificationTrigger(timeInterval: interval, repeats: false)
                    let req = UNNotificationRequest(identifier: "folio_meeting_\(id)", content: content, trigger: trigger)
                    center.add(req)
                }
            }
        }
    }
}

final class AIProxyBridge: NSObject, WKScriptMessageHandler {
    weak var webView: WKWebView?

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any],
              let reqId = body["id"] as? String,
              let urlStr = body["url"] as? String,
              let apiKey = body["apiKey"] as? String,
              let payloadStr = body["payload"] as? String,
              let url = URL(string: urlStr) else { return }

        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.timeoutInterval = 90
        req.setValue("Bearer \(apiKey)", forHTTPHeaderField: "Authorization")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = payloadStr.data(using: .utf8)

        URLSession.shared.dataTask(with: req) { [weak self] data, resp, err in
            let status = (resp as? HTTPURLResponse)?.statusCode ?? 0
            let resultDict: [String: Any]
            if let err = err {
                resultDict = ["ok": false, "status": status, "body": err.localizedDescription]
            } else {
                let text = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
                resultDict = ["ok": status >= 200 && status < 300, "status": status, "body": text]
            }
            let jsonData = (try? JSONSerialization.data(withJSONObject: resultDict)) ?? Data()
            let b64 = jsonData.base64EncodedString()
            DispatchQueue.main.async {
                self?.webView?.evaluateJavaScript("window.__onAiResponse && window.__onAiResponse('\(reqId)', '\(b64)');", completionHandler: nil)
            }
        }.resume()
    }
}

class AppDelegate: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, UNUserNotificationCenterDelegate {
    var window: NSWindow!
    var webView: WKWebView!
    private let notifBridge = NotificationBridge()
    private let aiBridge = AIProxyBridge()

    func applicationDidFinishLaunching(_ notification: Notification) {
        let center = UNUserNotificationCenter.current()
        center.delegate = self
        center.requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in }
        setupMenu()
        setupWindow()
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .sound, .list])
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
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Quit Atelier Agency OS", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appMenuItem.submenu = appMenu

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
        let rect = NSRect(x: 0, y: 0, width: 1280, height: 820)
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
        window.backgroundColor = NSColor(red: 0.078, green: 0.078, blue: 0.086, alpha: 1.0)
        window.minSize = NSSize(width: 900, height: 600)

        let wwwURL = URL(fileURLWithPath: Bundle.main.resourcePath ?? "").appendingPathComponent("www")
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.setURLSchemeHandler(LocalSchemeHandler(wwwRoot: wwwURL), forURLScheme: "app")
        config.userContentController.add(notifBridge, name: "notifications")
        config.userContentController.add(aiBridge, name: "aiProxy")

        webView = WKWebView(frame: rect, configuration: config)
        aiBridge.webView = webView
        webView.autoresizingMask = [.width, .height]
        webView.uiDelegate = self
        webView.navigationDelegate = self
        webView.setValue(false, forKey: "drawsBackground")

        let container = NSVisualEffectView(frame: rect)
        container.material = .sidebar
        container.blendingMode = .behindWindow
        container.state = .active
        container.autoresizingMask = [.width, .height]
        container.addSubview(webView)
        window.contentView = container
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)

        webView.load(URLRequest(url: URL(string: "app://local/index.html")!))
    }

    @objc private func reloadPage() {
        webView.reload()
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url {
            NSWorkspace.shared.open(url)
        }
        return nil
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
