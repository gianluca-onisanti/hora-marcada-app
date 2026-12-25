# Regras do R8 que o módulo leva para o app (consumerProguardFiles).
#
# Conferidas fora do EAS rodando o R8 do build-tools só sobre o NewPipe e as dependências
# dele (ver PLANO.md, "Verificação"): um build inteiro leva 17 minutos para chegar ao R8.

# Rhino, o motor de JavaScript que o NewPipe usa para decifrar o player do YouTube,
# referencia APIs da JVM que o Android não tem e que ele não usa aqui: java.beans (o
# conversor para JSON), javax.script (o adaptador JSR-223) e jdk.dynalink (o otimizador
# que compila JavaScript para bytecode; no Android o Rhino só interpreta).
-dontwarn java.beans.**
-dontwarn javax.script.**
-dontwarn jdk.dynalink.**
-dontwarn org.mozilla.javascript.tools.**

# O NewPipe e o Rhino carregam classes por reflexão (os padrões de "há 3 dias" por
# idioma, os objetos do Rhino). Encolher ou renomear essas classes quebraria a extração
# só em tempo de execução, no meio de um download — então ficam inteiras.
-keep class org.schabi.newpipe.extractor.** { *; }
-keep class org.mozilla.javascript.** { *; }
-keep class org.mozilla.classfile.ClassFileWriter
