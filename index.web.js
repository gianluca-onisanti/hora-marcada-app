// Ponto de entrada da versão web (só para olhar as telas; ver app.config.js).
//
// Na web o expo-sqlite roda num worker que carrega o WebAssembly em segundo plano, e
// toda chamada síncrona falha até ele terminar. O app abre o banco de forma síncrona
// (src/db/client.ts), então esperamos o worker com uma abertura assíncrona antes de
// carregar qualquer tela.
import { openDatabaseAsync } from 'expo-sqlite';

openDatabaseAsync(':memory:')
  .then((probe) => probe.closeAsync())
  .catch((error) => console.error('SQLite na web não carregou:', error))
  .finally(() => require('expo-router/entry'));
