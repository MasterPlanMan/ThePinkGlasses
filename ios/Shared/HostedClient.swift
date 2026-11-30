import Foundation

enum HostedClient {
    static var isConfigured: Bool { (try? baseURL()) != nil }
    private static func baseURL() throws -> URL {
        guard let raw = Bundle.main.object(forInfoDictionaryKey: "PinkServiceURL") as? String,
              let url = URL(string: raw), url.scheme == "https", let host = url.host,
              !host.hasSuffix(".invalid"), !raw.contains("$("), url.user == nil, url.password == nil,
              url.query == nil, url.fragment == nil else { throw PinkError("O serviço pago ainda não foi configurado nesta versão.") }
        return url
    }
    static func call(_ path: String, token: String? = nil, body: [String: Any]? = nil, method: String? = nil) async throws -> [String: Any] {
        let base = try baseURL()
        var request = URLRequest(url: base.appendingPathComponent("v1/" + path))
        request.timeoutInterval = 55
        if let token, !token.isEmpty { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        request.httpMethod = method ?? (body == nil ? "GET" : "POST")
        if let body = body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let session = URLSession(configuration: .ephemeral)
        defer { session.invalidateAndCancel() }
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse,
              let result = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { throw PinkError("Resposta inválida do serviço.") }
        guard http.statusCode == 200, result["ok"] as? Bool == true else {
            throw PinkError(result["error"] as? String ?? "Serviço indisponível. Tente novamente.")
        }
        return result
    }
}
