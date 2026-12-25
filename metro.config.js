const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// As migrações do Drizzle são arquivos .sql importados como texto.
config.resolver.sourceExts.push('sql');

// Versão web (só para olhar as telas no navegador): o expo-sqlite roda em WebAssembly
// e precisa de SharedArrayBuffer, que o navegador só libera com estes cabeçalhos.
if (!config.resolver.assetExts.includes('wasm')) {
  config.resolver.assetExts.push('wasm');
}
const enhanceMiddleware = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, metroServer) => {
  const enhanced = enhanceMiddleware ? enhanceMiddleware(middleware, metroServer) : middleware;
  return (req, res, next) => {
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    return enhanced(req, res, next);
  };
};

module.exports = config;
