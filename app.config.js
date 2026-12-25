/**
 * O app é só Android. A versão web existe só para olhar as telas no navegador
 * (`npm run web`), sem o motor de alarme nem o áudio, que são nativos.
 *
 * O que é da web só entra quando HORA_MARCADA_WEB está definida: assim a configuração
 * que o fingerprint vê continua igual e o próximo APK segue sendo só repack. A lista de
 * plataformas fica aqui e não no app.json porque o `expo start --web` lê o app.json cru
 * e recusa a web se ela não estiver lá.
 */
const WEB = Boolean(process.env.HORA_MARCADA_WEB);

// O expo-sqlite na web precisa de SharedArrayBuffer, que o navegador só libera numa
// página com estes cabeçalhos.
const ISOLATION_HEADERS = {
  'Cross-Origin-Embedder-Policy': 'credentialless',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

module.exports = ({ config }) => {
  if (!WEB) return { ...config, platforms: ['android'] };
  return {
    ...config,
    platforms: ['android', 'web'],
    plugins: config.plugins.map((plugin) =>
      plugin === 'expo-router' ? ['expo-router', { headers: ISOLATION_HEADERS }] : plugin,
    ),
  };
};
