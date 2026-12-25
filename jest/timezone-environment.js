/**
 * Ambiente Node do Jest que roda o arquivo num fuso escolhido.
 *
 * Atribuir `process.env.TZ` de dentro de um teste não funciona: o Jest entrega a cada
 * arquivo uma cópia isolada de `process.env`, e o `Date` do V8 nunca vê a mudança.
 * Este ambiente roda no processo de verdade do worker e muda o fuso lá, antes dos
 * testes do arquivo. Uso, no topo do arquivo de teste:
 *
 *   /** @jest-environment ./jest/timezone-environment.js
 *       @jest-environment-options {"timezone": "America/New_York"} *\/
 *
 * Sem `timezone`, usa America/Sao_Paulo, o fuso de quem usa o app.
 */
const { TestEnvironment } = require('jest-environment-node');

class TimezoneEnvironment extends TestEnvironment {
  constructor(config, context) {
    super(config, context);
    const timezone = config.projectConfig.testEnvironmentOptions?.timezone ?? 'America/Sao_Paulo';
    // O worker reaproveita o processo entre arquivos: o fuso é posto em todo arquivo
    // que usa este ambiente, nunca herdado do anterior.
    process.env.TZ = timezone;
    this.global.process.env.TZ = timezone;
  }
}

module.exports = TimezoneEnvironment;
