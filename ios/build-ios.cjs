// Run on the development machine to sync the existing extension and emit Xcode files.
// The emitted project is checked in: opening it on a Mac requires no Node install.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const root=__dirname,repo=path.dirname(root),resources=path.join(root,'Extension/Resources');
fs.mkdirSync(resources,{recursive:true});
for(const file of ['i18n.js','locale-ui.js','usage.js','content.js','comment-utils.js','instagram-comments.js','popup.html','popup.js','icon128.png']){
 let data=fs.readFileSync(path.join(repo,'extension',file));
 if(file.endsWith('.js')||file.endsWith('.html')){
  let s=data.toString();
  if(file==='content.js')s=s.replace('(() => {','(() => {\n  const chrome=globalThis.browser||globalThis.chrome;');
  if(file==='content.js')s=s.replace('`${active.size} exibidos · ${result.requests}/${result.maxRequests} solicitações ao programa auxiliar`','Number.isFinite(result.credits)?`${active.size} exibidos · ${result.credits} unidades restantes`:`${active.size} exibidos · ${result.requests}/${result.maxRequests} solicitações ao programa auxiliar`');
  if(file.endsWith('.js')||file.endsWith('.html'))s=s.replaceAll('Google Gemini','serviço de IA selecionado');
  if(file==='popup.js')s='const chrome=globalThis.browser||globalThis.chrome;\n'+s;
  if(file==='popup.js')s=s.replace('(www\\.)?','((?:www|m)\\.)?');
  if(file==='popup.html')s=s.replace('<meta charset="utf-8">','<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">').replace('width:390px','width:100%;max-width:390px;min-width:280px');
  if(file==='popup.html')s=s.replace('id="usage" href="options.html" target="_blank"','id="usage" href="pinkglasses://subscription"');
  data=s;
 }
 fs.writeFileSync(path.join(resources,file),data);
}
for(const file of ['background.js','options.html','options.js'])fs.copyFileSync(path.join(root,'Web',file),path.join(resources,file));
fs.copyFileSync(path.join(repo,'prompt.json'),path.join(root,'Extension/prompt.json'));
fs.writeFileSync(path.join(resources,'manifest.json'),JSON.stringify({manifest_version:3,name:'Pink Glasses',version:'1.1.0',description:'Pink Glasses for Safari',permissions:['storage','activeTab','scripting','nativeMessaging'],host_permissions:['https://facebook.com/*','https://www.facebook.com/*','https://m.facebook.com/*','https://instagram.com/*','https://www.instagram.com/*'],background:{scripts:['i18n.js','background.js'],persistent:false},action:{default_title:'Pink Glasses',default_popup:'popup.html',default_icon:'icon128.png'},icons:{128:'icon128.png'},options_ui:{page:'options.html',open_in_tab:true}},null,2)+'\n');
const extensionResourcePaths=fs.readdirSync(resources,{withFileTypes:true})
 .filter(entry=>entry.isFile()).map(entry=>`Extension/Resources/${entry.name}`).sort();
const objects={},id=s=>crypto.createHash('sha256').update(s).digest('hex').slice(0,24).toUpperCase();
function add(name,object){const ref=id(name);objects[ref]=object;return ref;}
const files={};
const projectFiles={'App/PaidView.swift':'sourcecode.swift','Shared/HostedClient.swift':'sourcecode.swift','App/PinkGlassesApp.swift':'sourcecode.swift','Shared/Configuration.swift':'sourcecode.swift','Extension/SafariWebExtensionHandler.swift':'sourcecode.swift','Extension/GeminiService.swift':'sourcecode.swift','Extension/RequestBudget.swift':'sourcecode.swift','Extension/prompt.json':'text.json','Signing.xcconfig':'text.xcconfig','App/Info.plist':'text.plist.xml','Extension/Info.plist':'text.plist.xml','Shared/PinkGlasses.entitlements':'text.plist.entitlements'};
const resourceTypes={'.html':'text.html','.js':'sourcecode.javascript','.json':'text.json','.png':'image.png'};
for(const resourcePath of extensionResourcePaths)projectFiles[resourcePath]=resourceTypes[path.extname(resourcePath)]||'text';
for(const [p,type] of Object.entries(projectFiles))files[p]=add(p,{isa:'PBXFileReference',lastKnownFileType:type,path:p,sourceTree:'<group>'});
const appProduct=add('appProduct',{isa:'PBXFileReference',explicitFileType:'wrapper.application',path:'PinkGlasses.app',sourceTree:'BUILT_PRODUCTS_DIR'});
const extProduct=add('extProduct',{isa:'PBXFileReference',explicitFileType:'wrapper.app-extension',path:'PinkGlassesExtension.appex',sourceTree:'BUILT_PRODUCTS_DIR'});
const products=add('products',{isa:'PBXGroup',children:[appProduct,extProduct],name:'Products',sourceTree:'<group>'});
const group=add('group',{isa:'PBXGroup',children:[...Object.values(files),products],sourceTree:'<group>'});
function phase(name,isa,paths){return add(name,{isa,buildActionMask:2147483647,files:paths.map(p=>add(name+p,{isa:'PBXBuildFile',fileRef:files[p]})),runOnlyForDeploymentPostprocessing:0});}
const appSources=phase('appSources','PBXSourcesBuildPhase',['App/PinkGlassesApp.swift','App/PaidView.swift','Shared/Configuration.swift','Shared/HostedClient.swift']);
const extSources=phase('extSources','PBXSourcesBuildPhase',['Shared/Configuration.swift','Shared/HostedClient.swift','Extension/SafariWebExtensionHandler.swift','Extension/GeminiService.swift','Extension/RequestBudget.swift']);
const extResources=phase('extResources','PBXResourcesBuildPhase',[...extensionResourcePaths,'Extension/prompt.json']);
const embed=add('embed',{isa:'PBXCopyFilesBuildPhase',buildActionMask:2147483647,dstPath:'',dstSubfolderSpec:13,files:[add('embedFile',{isa:'PBXBuildFile',fileRef:extProduct,settings:{ATTRIBUTES:['CodeSignOnCopy','RemoveHeadersOnCopy']}})],name:'Embed App Extensions',runOnlyForDeploymentPostprocessing:0});
const projectID=id('project'),appID=id('app'),extID=id('ext');
const proxy=add('proxy',{isa:'PBXContainerItemProxy',containerPortal:projectID,proxyType:1,remoteGlobalIDString:extID,remoteInfo:'PinkGlassesExtension'});
const dependency=add('dependency',{isa:'PBXTargetDependency',target:extID,targetProxy:proxy});
function configs(name,settings){return add(name+'List',{isa:'XCConfigurationList',buildConfigurations:['Debug','Release'].map(kind=>add(name+kind,{isa:'XCBuildConfiguration',baseConfigurationReference:files['Signing.xcconfig'],buildSettings:{...settings,SWIFT_OPTIMIZATION_LEVEL:kind==='Debug'?'-Onone':'-O',DEBUG_INFORMATION_FORMAT:kind==='Debug'?'dwarf':'dwarf-with-dsym',...(kind==='Debug'?{SWIFT_ACTIVE_COMPILATION_CONDITIONS:'DEBUG'}:{})},name:kind})),defaultConfigurationIsVisible:0,defaultConfigurationName:'Release'});}
const common={SDKROOT:'iphoneos',IPHONEOS_DEPLOYMENT_TARGET:'16.0',SWIFT_VERSION:'5.0',SWIFT_STRICT_CONCURRENCY:'minimal',CLANG_ENABLE_MODULES:'YES',TARGETED_DEVICE_FAMILY:'1,2',CODE_SIGN_STYLE:'Automatic',CODE_SIGN_ENTITLEMENTS:'Shared/PinkGlasses.entitlements',GENERATE_INFOPLIST_FILE:'NO',MARKETING_VERSION:'1.0.0',CURRENT_PROJECT_VERSION:'1',SUPPORTED_PLATFORMS:'iphoneos iphonesimulator',SUPPORTS_MACCATALYST:'NO'};
add('app',{isa:'PBXNativeTarget',buildConfigurationList:configs('appConfig',{...common,PRODUCT_BUNDLE_IDENTIFIER:'$(PINK_APP_ID)',PRODUCT_NAME:'$(TARGET_NAME)',INFOPLIST_FILE:'App/Info.plist',LD_RUNPATH_SEARCH_PATHS:['$(inherited)','@executable_path/Frameworks']}),buildPhases:[appSources,embed],buildRules:[],dependencies:[dependency],name:'PinkGlasses',productName:'PinkGlasses',productReference:appProduct,productType:'com.apple.product-type.application'});
add('ext',{isa:'PBXNativeTarget',buildConfigurationList:configs('extConfig',{...common,PRODUCT_BUNDLE_IDENTIFIER:'$(PINK_APP_ID).Extension',PRODUCT_NAME:'$(TARGET_NAME)',INFOPLIST_FILE:'Extension/Info.plist',APPLICATION_EXTENSION_API_ONLY:'YES',SKIP_INSTALL:'YES',LD_RUNPATH_SEARCH_PATHS:['$(inherited)','@executable_path/Frameworks','@executable_path/../../Frameworks']}),buildPhases:[extSources,extResources],buildRules:[],dependencies:[],name:'PinkGlassesExtension',productName:'PinkGlassesExtension',productReference:extProduct,productType:'com.apple.product-type.app-extension'});
add('project',{isa:'PBXProject',attributes:{BuildIndependentTargetsInParallel:'YES',LastUpgradeCheck:'1600',TargetAttributes:{[appID]:{CreatedOnToolsVersion:'16.0',SystemCapabilities:{'com.apple.Keychain':{enabled:1}}},[extID]:{CreatedOnToolsVersion:'16.0',SystemCapabilities:{'com.apple.Keychain':{enabled:1}}}}},buildConfigurationList:configs('projectConfig',{CLANG_ENABLE_MODULES:'YES'}),compatibilityVersion:'Xcode 14.0',developmentRegion:'pt-BR',hasScannedForEncodings:0,knownRegions:['pt-BR','en','Base'],mainGroup:group,productRefGroup:products,projectDirPath:'',projectRoot:'',targets:[appID,extID]});
function plist(value){if(Array.isArray(value))return '('+value.map(plist).join(', ')+')';if(value&&typeof value==='object')return '{\n'+Object.entries(value).map(([k,v])=>JSON.stringify(k)+' = '+plist(v)+';').join('\n')+'\n}';return typeof value==='number'?String(value):JSON.stringify(value);}
const projectDir=path.join(root,'PinkGlasses.xcodeproj');fs.mkdirSync(path.join(projectDir,'xcshareddata/xcschemes'),{recursive:true});
fs.writeFileSync(path.join(projectDir,'project.pbxproj'),'// !$*UTF8*$!\n'+plist({archiveVersion:1,classes:{},objectVersion:56,objects,rootObject:projectID})+'\n');
const ref=`<BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="${appID}" BuildableName="PinkGlasses.app" BlueprintName="PinkGlasses" ReferencedContainer="container:PinkGlasses.xcodeproj"/>`;
fs.writeFileSync(path.join(projectDir,'xcshareddata/xcschemes/PinkGlasses.xcscheme'),`<?xml version="1.0" encoding="UTF-8"?><Scheme LastUpgradeVersion="1600" version="1.3"><BuildAction parallelizeBuildables="YES" buildImplicitDependencies="YES"><BuildActionEntries><BuildActionEntry buildForTesting="YES" buildForRunning="YES" buildForProfiling="YES" buildForArchiving="YES" buildForAnalyzing="YES">${ref}</BuildActionEntry></BuildActionEntries></BuildAction><LaunchAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.IDEFoundation.Launcher.LLDB" launchStyle="0" useCustomWorkingDirectory="NO" ignoresPersistentStateOnLaunch="NO" debugDocumentVersioning="YES" debugServiceExtension="internal" allowLocationSimulation="YES"><BuildableProductRunnable runnableDebuggingMode="0">${ref}</BuildableProductRunnable></LaunchAction><ProfileAction buildConfiguration="Release" shouldUseLaunchSchemeArgsEnv="YES" savedToolIdentifier="" useCustomWorkingDirectory="NO" debugDocumentVersioning="YES"><BuildableProductRunnable runnableDebuggingMode="0">${ref}</BuildableProductRunnable></ProfileAction><AnalyzeAction buildConfiguration="Debug"/><ArchiveAction buildConfiguration="Release" revealArchiveInOrganizer="YES"/></Scheme>`);
console.log('Prepared ios/PinkGlasses.xcodeproj and bundled Safari resources.');
