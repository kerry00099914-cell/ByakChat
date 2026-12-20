import UIKit
import WebKit

class ViewController: UIViewController, WKScriptMessageHandler, UIScrollViewDelegate {
    private var webView: WKWebView!
    private var bottom: NSLayoutConstraint!

    override var preferredStatusBarStyle: UIStatusBarStyle { return .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black

        let config = WKWebViewConfiguration()
        config.userContentController.add(self, name: "net")
        webView = WKWebView(frame: .zero, configuration: config)
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.isOpaque = false
        webView.backgroundColor = .black
        webView.scrollView.backgroundColor = .black
        webView.scrollView.bounces = false
        webView.scrollView.delegate = self
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        view.addSubview(webView)

        bottom = webView.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            bottom,
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])

        NotificationCenter.default.addObserver(self, selector: #selector(keyboardChanged(_:)),
                                               name: UIResponder.keyboardWillChangeFrameNotification, object: nil)

        if let url = Bundle.main.url(forResource: "index", withExtension: "html") {
            webView.loadFileURL(url, allowingReadAccessTo: Bundle.main.bundleURL)
        }
    }

    // keep the page from being scrolled by the keyboard; the web layout resizes instead
    func scrollViewDidScroll(_ scrollView: UIScrollView) {
        if scrollView.contentOffset != .zero { scrollView.contentOffset = .zero }
    }

    @objc private func keyboardChanged(_ n: Notification) {
        guard let end = (n.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue else { return }
        let h = max(0, view.bounds.height - view.convert(end, from: nil).minY)
        let dur = (n.userInfo?[UIResponder.keyboardAnimationDurationUserInfoKey] as? Double) ?? 0.25
        bottom.constant = -h
        UIView.animate(withDuration: dur) { self.view.layoutIfNeeded() }
    }

    // network requests from the page (avoids CORS)
    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let d = message.body as? [String: Any],
              let id = d["id"] as? Int,
              let urlStr = d["url"] as? String,
              let url = URL(string: urlStr) else { return }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 90)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let key = d["key"] as? String, !key.isEmpty {
            req.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
        }
        req.httpBody = (d["payload"] as? String)?.data(using: .utf8)

        URLSession.shared.dataTask(with: req) { [weak self] data, resp, err in
            let status = (resp as? HTTPURLResponse)?.statusCode ?? 0
            var text = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            if text.isEmpty, let err = err { text = err.localizedDescription }
            let obj: [String: Any] = ["id": id, "status": status, "body": text]
            guard let json = try? JSONSerialization.data(withJSONObject: obj),
                  var js = String(data: json, encoding: .utf8) else { return }
            js = js.replacingOccurrences(of: "\u{2028}", with: "\\u2028").replacingOccurrences(of: "\u{2029}", with: "\\u2029")
            DispatchQueue.main.async {
                self?.webView.evaluateJavaScript("window.__netResp(" + js + ")", completionHandler: nil)
            }
        }.resume()
    }
}
