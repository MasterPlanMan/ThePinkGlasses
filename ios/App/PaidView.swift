import SwiftUI
import StoreKit

// Purchase fulfillment is always verified and deduplicated by the backend.
struct PaidView: View {
    @State private var code = ""
    @State private var model = "gpt-5.4-nano"
    @State private var credits: Int?
    @State private var paid = false
    @State private var product: Product?
    @State private var packCredits = 0
    @State private var status = "Conecte sua conta para consultar os créditos."
    @State private var working = false
    @State private var accountID: UUID?
    @State private var connectedToken = ""
    @State private var subscribed = false

    var body: some View {
        Form {
            Section("OpenAI com créditos") {
                Text("Sem chave de API pessoal. Os comentários passam pelo serviço Pink Glasses e são enviados à OpenAI. Nada é publicado nas redes sociais.")
                if !HostedClient.isConfigured {
                    Text("Compras ainda indisponíveis: configure o serviço HTTPS e o produto no App Store Connect para testar.")
                }
                SecureField("Código da conta de teste", text: $code)
                    .textInputAutocapitalization(.never).autocorrectionDisabled()
                Text("Durante o piloto, o responsável fornece este código privado. Guarde-o para recuperar seu saldo em outro dispositivo. Não é uma chave da OpenAI.").font(.footnote)
                Button("Conectar conta") { Task { await connect() } }.disabled(working || !HostedClient.isConfigured)
                if let credits = credits { Text("Saldo: \(credits) créditos").font(.headline) }
                Text("500 créditos iniciais no piloto para nano. A assinatura libera mini e inclui 500 créditos por mês, sem acumular para o mês seguinte.")
            }
            Section("Modelo") {
                Picker("Modelo OpenAI", selection: $model) {
                    Text("Nano · 1 crédito por comentário").tag("gpt-5.4-nano")
                    Text("Mini · 4 créditos por comentário").tag("gpt-5.4-mini")
                }
                Text("Alterar o tom ou modelo pode gerar novas reescritas e consumir créditos. Comentários processados sem mudanças também contam. Falhas de geração são reembolsadas.").font(.footnote)
                if !paid { Text("Assine para liberar o mini.").font(.footnote) }
                Button("Usar este modelo no Safari") { saveModel() }
                    .disabled(working || accountID == nil || (model == "gpt-5.4-mini" && !paid))
            }
            Section("Assinatura mensal") {
                if let product = product {
                    Button("Assinar · \(product.displayPrice)/mês · \(packCredits) créditos") { Task { await purchase(product) } }
                        .disabled(working || accountID == nil || subscribed)
                    Text("Renovação automática mensal até o cancelamento. O saldo mensal é substituído por 500 créditos a cada renovação; não acumula. A Apple mostra o preço local antes de confirmar.").font(.footnote)
                } else { Text("A assinatura aparece após conectar a conta e carregar o produto da App Store.") }
                Link("Gerenciar ou cancelar assinatura", destination: URL(string: "https://apps.apple.com/account/subscriptions")!)
                Button("Restaurar assinatura e atualizar saldo") { Task { await refreshAndRecover() } }
                    .disabled(working || accountID == nil)
                Text("Use o mesmo código de conta para restaurar. Cancelar a renovação mantém o acesso até o fim do período pago. Depois disso, créditos mensais não utilizados expiram.").font(.footnote)
                if working { ProgressView() }
                Text(status).font(.footnote).accessibilityIdentifier("paid-status")
            }
        }
        .navigationTitle("OpenAI · créditos")
        .task {
            if let saved = try? KeyStore.load(), saved.isHosted {
                code = saved.key; model = saved.model
                await connect()
            }
            // Keep listening while the screen is open. Unfinished transactions are retried on next visit.
            for await result in StoreKit.Transaction.updates {
                if Task.isCancelled { break }
                do { try await deliver(result) } catch { status = error.localizedDescription }
            }
        }
    }
    @MainActor private func connect() async {
        working = true; defer { working = false }
        accountID = nil; product = nil; credits = nil; paid = false
        do {
            let token = code.trimmingCharacters(in: .whitespacesAndNewlines)
            let account = try await HostedClient.call("account", token: token)
            guard let id = account["id"] as? String, let uuid = UUID(uuidString: id) else { throw PinkError("Conta inválida.") }
            code = token; connectedToken = token; accountID = uuid
            credits = account["credits"] as? Int; paid = (account["paid"] as? Int ?? 0) != 0
            subscribed = account["subscriptionActive"] as? Bool ?? false
            if !paid { model = "gpt-5.4-nano" }
            try KeyStore.save(key: token, model: model, provider: "openai")
            status = "Conta conectada. O Safari usará o modelo salvo."
            if let productID = account["productID"] as? String {
                packCredits = account["packCredits"] as? Int ?? 0
                product = try await Product.products(for: [productID]).first
                if product?.type != .autoRenewable || product?.subscription?.subscriptionPeriod.unit != .month || product?.subscription?.subscriptionPeriod.value != 1 { product = nil }
                if product == nil { status = "Conta conectada. Produto não disponível nesta conta/região de teste da App Store." }
            }
            for await transaction in StoreKit.Transaction.unfinished { try await deliver(transaction) }
            for await transaction in StoreKit.Transaction.currentEntitlements { try await deliver(transaction) }
        } catch { status = error.localizedDescription }
    }
    private func saveModel() {
        do {
            guard accountID != nil, model != "gpt-5.4-mini" || paid else { throw PinkError("Conecte uma conta com acesso ao modelo.") }
            try KeyStore.save(key: connectedToken, model: model, provider: "openai")
            status = "Modelo salvo. O Safari detecta a mudança automaticamente."
        } catch { status = error.localizedDescription }
    }
    @MainActor private func deliver(_ result: VerificationResult<StoreKit.Transaction>) async throws {
        guard case .verified(let transaction) = result else { throw PinkError("A Apple não verificou esta compra.") }
        guard let accountID = accountID, transaction.appAccountToken == accountID else { return }
        let response = try await HostedClient.call("purchases", token: connectedToken, body: ["signedTransaction": result.jwsRepresentation])
        credits = response["credits"] as? Int; paid = (response["paid"] as? Int ?? 0) != 0
        subscribed = response["subscriptionActive"] as? Bool ?? false
        await transaction.finish() // Only after durable server fulfillment, never on network failure.
        status = "Compra confirmada e saldo atualizado."
    }
    @MainActor private func purchase(_ product: Product) async {
        guard let accountID = accountID else { return }
        working = true; defer { working = false }
        do {
            switch try await product.purchase(options: [.appAccountToken(accountID)]) {
            case .success(let verification): try await deliver(verification)
            case .pending: status = "Compra pendente de aprovação. Nenhum crédito adicionado ainda."
            case .userCancelled: status = "Compra cancelada."
            @unknown default: status = "Estado de compra desconhecido. Atualize para verificar."
            }
        } catch { status = "Não foi possível confirmar: \(error.localizedDescription). Compras pendentes serão recuperadas; não compre novamente para tentar corrigir." }
    }
    @MainActor private func refreshAndRecover() async {
        do { try await AppStore.sync() } catch { status = "Não foi possível restaurar a assinatura."; return }
        await connect()
    }
}
