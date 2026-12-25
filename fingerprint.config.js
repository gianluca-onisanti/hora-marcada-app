/**
 * O fingerprint decide se o APK precisa de build completo (o nativo mudou) ou se
 * basta o repack (só o JS mudou). Ver .eas/workflows/apk.yml.
 *
 * Começa do preset "balanced" (o padrão) e ignora também o .gitignore e os scripts do
 * package.json: nenhum dos dois entra no APK, e sem isso adicionar um script ou uma
 * pasta ao .gitignore forçaria um build completo.
 *
 * Um `sourceSkips` explícito substitui o do preset em vez de somar, por isso a lista
 * repete os itens do balanced.
 *
 * @type {import('@expo/fingerprint').Config}
 */
module.exports = {
  sourceSkips: [
    // do preset balanced
    'PackageJsonAndroidAndIosScriptsIfNotContainRun',
    'ExpoConfigVersions',
    'ExpoConfigRuntimeVersionIfString',
    'EasJson',
    'Easignore',
    'AutolinkingConfigPaths',
    // do Hora Marcada
    'GitIgnore',
    'PackageJsonScriptsAll',
  ],
};
