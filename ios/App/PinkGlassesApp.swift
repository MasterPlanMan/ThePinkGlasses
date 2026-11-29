import SwiftUI
import Foundation

@main
struct PinkGlassesApp: App {
    var body: some Scene { WindowGroup { ConfigurationView() } }
}

struct ConfigurationView: View {
    @State private var key = ""
    @State private var model = "gemini-flash-lite-latest"
    @State private var status = "Configure sua chave para começar."
    @State private var hasSavedKey = false
    @State private var checking = false
    @State private var showRemove = false
    @State private var showSubscription = false

    var body: some View {
        NavigationStack {
            Form {
                Section("Escolha o serviço") {
                    NavigationLink("OpenAI · nano / mini · créditos") { PaidView() }
                    Text("Gemini com sua própria chave continua disponível abaixo. Salvar uma configuração define o serviço usado pelo Safari.").font(.footnote)
                }
                Section("Gemini no seu iPhone") {
                    Text("A chave fica no Keychain deste dispositivo. Ela não é enviada ao JavaScript, sincronizada pelo iCloud nem incluída no download.")
                    SecureField(hasSavedKey ? "Nova chave (deixe vazio para manter)" : "Chave de API do Gemini", text: $key)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                    TextField("Identificador do modelo", text: $model)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                    Button("Salvar no Keychain") { save() }.disabled(checking)
                    Button("Verificar chave e modelo") { Task { await verify() } }.disabled(checking)
                    if checking { ProgressView() }
                    Text(status).font(.footnote).accessibilityIdentifier("configuration-status")
                    Link("Obter uma chave no Google AI Studio", destination: URL(string: "https://aistudio.google.com/api-keys")!)
                    if hasSavedKey { Button("Apagar chave salva", role: .destructive) { showRemove = true } }
                }
                Section("Ativar no Safari") {
                    Text("1. Abra Ajustes → Apps → Safari → Extensões → Pink Glasses e ative a extensão. Em versões anteriores do iOS, Safari fica diretamente nos Ajustes.")
                    Text("2. No Safari, abra uma publicação ou Reel público do Facebook ou Instagram e seus comentários.")
                    Text("3. No menu da página do Safari, abra Pink Glasses, permita acesso ao site e toque em Ativar reescrita ao vivo.")
                    Text("Funciona no Safari, não no Chrome nem nos aplicativos do Facebook ou Instagram. Os layouts móveis ainda precisam de validação no dispositivo.")
                }
                Section("Privacidade e limites") {
                    Text("Ao ativar, os comentários selecionados são enviados diretamente do iPhone ao Google Gemini. Use apenas discussões públicas. Dados pessoais no texto podem permanecer; a anonimização não é garantida. Nada é publicado ou editado na rede social.")
                    Text("Até 20 comentários por lote, 100 solicitações de reescrita por dia UTC e pelo menos 15 segundos entre solicitações. O contador persiste quando o Safari suspende a extensão. Isso não garante gratuidade. Verificações de chave consultam o catálogo de modelos e não usam a cota local de reescrita.")
                    Text("Conteúdo do plano gratuito pode ser usado para melhorar produtos do Google. Confira as cotas e a cobrança no seu projeto.")
                    Link("Preços do Gemini", destination: URL(string: "https://ai.google.dev/gemini-api/docs/pricing")!)
                }
            }
            .navigationTitle("Pink Glasses")
            .onAppear { load() }
            .onOpenURL { url in if url.scheme == "pinkglasses" && url.host == "subscription" { showSubscription = true } }
            .sheet(isPresented: $showSubscription) { NavigationStack { PaidView() } }
            .confirmationDialog("Apagar a chave deste iPhone?", isPresented: $showRemove, titleVisibility: .visible) {
                Button("Apagar chave", role: .destructive) {
                    do { try KeyStore.remove(); key = ""; hasSavedKey = false; status = "Chave apagada. Uma solicitação já em andamento pode terminar." }
                    catch { status = error.localizedDescription }
                }
            }
        }.tint(Color(red: 0.57, green: 0.21, blue: 0.38))
    }
    private func load() {
        hasSavedKey = false
        do {
            if let saved = try KeyStore.load() {
                if saved.isHosted { key = ""; status = "OpenAI está ativo. Informe uma chave Gemini para trocar de serviço." }
                else { model = saved.model; hasSavedKey = true; status = "Chave salva. Abra o Safari para usar a extensão." }
            }
        }
        catch { status = error.localizedDescription }
    }
    private func save() {
        do {
            let saved = try KeyStore.load()
            let value = key.isEmpty ? (saved?.isHosted == false ? saved?.key ?? "" : "") : key
            try KeyStore.save(key: value, model: model.trimmingCharacters(in: .whitespacesAndNewlines))
            key = ""; hasSavedKey = true; status = "Configuração salva. A extensão detecta a alteração automaticamente."
        } catch { status = error.localizedDescription }
    }
    @MainActor private func verify() async {
        checking = true; defer { checking = false }
        do {
            let saved = try KeyStore.load()
            let value = key.isEmpty ? (saved?.isHosted == false ? saved?.key ?? "" : "") : key.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !value.isEmpty, Configuration.validModel(model) else { throw PinkError("Informe a chave e o identificador do modelo.") }
            var request = URLRequest(url: URL(string: "https://generativelanguage.googleapis.com/v1beta/models/\(model)")!)
            request.setValue(value, forHTTPHeaderField: "x-goog-api-key"); request.timeoutInterval = 20
            let session = URLSession(configuration: .ephemeral); defer { session.invalidateAndCancel() }
            let (data, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse, http.statusCode == 200 else { throw PinkError("Não foi possível consultar esse modelo. Confira a chave, o nome e o acesso no AI Studio.") }
            let json = try JSONSerialization.jsonObject(with: data) as? [String: Any]
            guard (json?["supportedGenerationMethods"] as? [String])?.contains("generateContent") == true else { throw PinkError("Esse modelo não oferece generateContent.") }
            status = "Chave e modelo encontrados. Salve a configuração. A primeira reescrita ainda pode encontrar restrições de cota ou acesso."
        } catch { status = (error as? PinkError)?.message ?? "Falha de conexão ao verificar o modelo. Tente novamente." }
    }
}
