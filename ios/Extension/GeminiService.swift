import Foundation
import CryptoKit
import CoreFoundation

actor GeminiService {
    static let shared = GeminiService()
    private var busy = false
    private func matches(_ value: String, _ pattern: String) -> Bool {
        value.range(of: pattern, options: .regularExpression) != nil
    }
    private func rows(_ value: Any?) throws -> [[String: String]] {
        guard let rows = value as? [[String: String]], (1...20).contains(rows.count) else { throw PinkError("Envie de 1 a 20 comentários.") }
        var ids = Set<String>(); var length = 0
        for row in rows {
            guard let id = row["id"], matches(id, "^[a-zA-Z0-9_-]{1,40}$"), ids.insert(id).inserted,
                  let text = row["text"], !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                  text.utf16.count <= 4000 else { throw PinkError("Dados de comentário inválidos.") }
            length += text.utf16.count
        }
        guard length <= 12000 else { throw PinkError("O lote ultrapassa 12.000 caracteres.") }
        return rows
    }
    private func settings(_ value: Any?) throws -> [String: Int] {
        guard let raw = value as? [String: Any] else { throw PinkError("Configurações inválidas.") }
        var result: [String: Int] = [:]
        for name in ["annoyance", "clown", "echo", "politeness"] {
            guard let number = raw[name] as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID(),
                  number.doubleValue.isFinite, number.doubleValue == Double(number.intValue) else { throw PinkError("Configurações inválidas.") }
            let low = name == "echo" ? -3 : name == "politeness" ? -1 : 0
            let high = name == "politeness" ? 1 : 3
            guard (low...high).contains(number.intValue) else { throw PinkError("Configurações fora dos limites.") }
            result[name] = number.intValue
        }
        return result
    }
    func handle(_ message: [String: Any]) async -> [String: Any] {
        do {
            guard let type = message["type"] as? String, ["health", "rewrite"].contains(type) else { throw PinkError("Operação não permitida.") }
            guard let config = try KeyStore.load() else { throw PinkError("Abra o aplicativo Pink Glasses e configure um serviço.") }
            guard Configuration.validModel(config.model) else { throw PinkError("Modelo inválido. Atualize a configuração no aplicativo.") }
            guard let url = Bundle.main.url(forResource: "prompt", withExtension: "json") else { throw PinkError("Arquivo de prompt ausente no pacote do aplicativo.") }
            let promptData = try Data(contentsOf: url)
            let revision = SHA256.hash(data: promptData).map { String(format: "%02x", $0) }.joined() + config.revision
            if config.isHosted {
                guard ["gpt-5.4-nano", "gpt-5.4-mini"].contains(config.model) else { throw PinkError("Escolha nano ou mini no aplicativo.") }
                if type == "health" {
                    let account = try await HostedClient.call("account", token: config.key)
                    return ["ok": true, "model": config.model, "credits": account["credits"] ?? 0, "usage": account["usage"] ?? [:],
                            "requests": 0, "maxRequests": 100, "promptRevision": (account["promptRevision"] as? String ?? "") + config.revision]
                }
                let input = try rows(message["comments"]), values = try settings(message["settings"])
                guard !busy else { throw PinkError("Já existe um lote em processamento. Aguarde.") }
                busy = true; defer { busy = false }
                var result = try await HostedClient.call("rewrite", token: config.key, body: ["model": config.model,
                    "comments": input, "settings": values, "requestID": UUID().uuidString])
                result["promptRevision"] = (result["promptRevision"] as? String ?? "") + config.revision
                result["requests"] = 0; result["maxRequests"] = 100
                return result
            }
            if type == "health" {
                return ["ok": true, "model": config.model, "requests": try RequestBudget.use(reserve: false), "maxRequests": 100, "promptRevision": revision]
            }
            let input = try rows(message["comments"]), values = try settings(message["settings"])
            guard !busy else { throw PinkError("Já existe um lote em processamento. Aguarde e retome.") }
            guard let prompt = try JSONSerialization.jsonObject(with: promptData) as? [String: String],
                  let base = prompt["base"], let style = prompt["style"],
                  let viewpoint = prompt[values["echo"] == 0 ? "original" : "echo"] else { throw PinkError("Prompt inválido.") }
            var instruction = [base, style, viewpoint].joined(separator: "\n")
            var replacements = values.mapValues { String($0) }
            replacements["direction"] = values["echo", default: 0] < 0 ? "political left" : "political right"
            replacements["strength"] = String(abs(values["echo", default: 0]))
            replacements["politenessLabel"] = [-1: "Vulgar", 0: "As is", 1: "Polite"][values["politeness", default: 1]]
            for (key, value) in replacements { instruction = instruction.replacingOccurrences(of: "{{\(key)}}", with: value) }
            let inputJSON = String(data: try JSONSerialization.data(withJSONObject: input), encoding: .utf8)!
            let payload: [String: Any] = [
                "systemInstruction": ["parts": [["text": instruction]]],
                "contents": [["role": "user", "parts": [["text": inputJSON]]]],
                "generationConfig": ["temperature": 0.2, "maxOutputTokens": 16384, "responseMimeType": "application/json",
                    "responseSchema": ["type": "ARRAY", "items": ["type": "OBJECT", "properties": ["id": ["type": "STRING"], "text": ["type": "STRING"]], "required": ["id", "text"]]]]
            ]
            var request = URLRequest(url: URL(string: "https://generativelanguage.googleapis.com/v1beta/models/\(config.model):generateContent")!)
            request.httpMethod = "POST"; request.timeoutInterval = 45
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.setValue(config.key, forHTTPHeaderField: "x-goog-api-key")
            request.httpBody = try JSONSerialization.data(withJSONObject: payload)
            let count = try RequestBudget.use(reserve: true)
            busy = true; defer { busy = false }
            let session = URLSession(configuration: .ephemeral); defer { session.invalidateAndCancel() }
            let (data, response) = try await session.data(for: request)
            let code = (response as? HTTPURLResponse)?.statusCode ?? 0
            guard code == 200 else {
                if code == 429 { throw PinkError("Cota do Gemini atingida. Confira os limites no AI Studio.") }
                if code == 401 || code == 403 { throw PinkError("Acesso recusado pelo Gemini. Confira a chave e o projeto no aplicativo.") }
                if code == 404 { throw PinkError("Modelo indisponível. Escolha outro identificador no aplicativo.") }
                throw PinkError("Falha no Gemini (HTTP \(code)). Os originais foram preservados.")
            }
            guard let envelope = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let candidates = envelope["candidates"] as? [[String: Any]], let first = candidates.first,
                  first["finishReason"] as? String == "STOP",
                  let content = first["content"] as? [String: Any], let parts = content["parts"] as? [[String: Any]] else { throw PinkError("O modelo não concluiu a reescrita. Os originais foram preservados.") }
            let text = parts.filter { ($0["thought"] as? Bool) != true }.compactMap { $0["text"] as? String }.joined()
            guard let decoded = text.data(using: .utf8), let output = try JSONSerialization.jsonObject(with: decoded) as? [[String: String]], output.count == input.count else { throw PinkError("Resposta incompleta do modelo.") }
            let expected = Set(input.compactMap { $0["id"] }); var seen = Set<String>()
            for row in output {
                guard let id = row["id"], expected.contains(id), seen.insert(id).inserted,
                      let text = row["text"], !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                      text.utf16.count <= 6000 else { throw PinkError("Resposta inválida. Os originais foram preservados.") }
            }
            return ["ok": true, "rewrites": output, "requests": count, "maxRequests": 100, "promptRevision": revision]
        } catch {
            return ["ok": false, "error": (error as? PinkError)?.message ?? "Falha de conexão ou resposta inválida. Os originais foram preservados."]
        }
    }
}
