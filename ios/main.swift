import UIKit
import WebKit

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

class ViewController: UIViewController, WKUIDelegate, WKNavigationDelegate {
    private var webView: WKWebView!

    override var preferredStatusBarStyle: UIStatusBarStyle {
        return .lightContent
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.078, green: 0.078, blue: 0.086, alpha: 1.0)

        let wwwURL = Bundle.main.bundleURL.appendingPathComponent("www")
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.allowsInlineMediaPlayback = true
        config.setURLSchemeHandler(LocalSchemeHandler(wwwRoot: wwwURL), forURLScheme: "app")

        webView = WKWebView(frame: view.bounds, configuration: config)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.uiDelegate = self
        webView.navigationDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = view.backgroundColor
        webView.scrollView.backgroundColor = view.backgroundColor
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        view.addSubview(webView)

        webView.load(URLRequest(url: URL(string: "app://local/index.html")!))
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url {
            UIApplication.shared.open(url)
        }
        return nil
    }
}

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        let win = UIWindow(frame: UIScreen.main.bounds)
        win.overrideUserInterfaceStyle = .dark
        win.rootViewController = ViewController()
        win.makeKeyAndVisible()
        self.window = win
        return true
    }
}
