package dev.gianluca.horamarcada.hora.audio

import android.util.Log
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.schabi.newpipe.extractor.NewPipe
import org.schabi.newpipe.extractor.ServiceList
import org.schabi.newpipe.extractor.downloader.Downloader
import org.schabi.newpipe.extractor.stream.AudioStream
import org.schabi.newpipe.extractor.stream.DeliveryMethod
import org.schabi.newpipe.extractor.stream.StreamInfo
import java.util.concurrent.TimeUnit
import org.schabi.newpipe.extractor.downloader.Request as NpRequest
import org.schabi.newpipe.extractor.downloader.Response as NpResponse

/** Um áudio remoto, já resolvido e pronto para baixar. */
data class RemoteAudio(
    val streamUrl: String,
    val title: String,
    val durationMs: Long,
    val mimeType: String,
    val bitrateKbps: Int?,
    /** A URL que o usuário colou. */
    val sourceUrl: String,
) {
    val extension: String
        get() = when {
            mimeType.contains("mp4") || mimeType.contains("m4a") || mimeType.contains("aac") -> "m4a"
            mimeType.contains("mpeg") || mimeType.contains("mp3") -> "mp3"
            mimeType.contains("ogg") -> "ogg"
            mimeType.contains("wav") -> "wav"
            mimeType.contains("flac") -> "flac"
            else -> "m4a"
        }

    fun toMap(): Map<String, Any?> = mapOf(
        "streamUrl" to streamUrl,
        "title" to title,
        "durationMs" to durationMs.toDouble(),
        "mimeType" to mimeType,
        "extension" to extension,
        "bitrateKbps" to bitrateKbps,
        "sourceUrl" to sourceUrl,
    )
}

class ResolveException(message: String, cause: Throwable? = null) : Exception(message, cause)

/**
 * Descobre o que baixar a partir de uma URL colada. Porte do Alvorada.
 *
 * Isola a única peça do app que **vai** quebrar sozinha: o extrator do YouTube depende
 * do player dele, que muda sem aviso. Quando isso acontecer, a URL direta de um arquivo
 * continua funcionando como saída manual.
 */
interface MediaResolver {
    fun handles(url: String): Boolean
    fun resolve(url: String): RemoteAudio
}

/** URLs diretas de arquivo — e a saída de emergência quando o YouTube quebrar. */
class DirectUrlResolver(private val client: OkHttpClient) : MediaResolver {

    override fun handles(url: String): Boolean = url.startsWith("http", ignoreCase = true)

    override fun resolve(url: String): RemoteAudio {
        val request = Request.Builder().url(url).head().build()
        val response = runCatching { client.newCall(request).execute() }
            .getOrElse { throw ResolveException("Não consegui alcançar esse endereço.", it) }

        response.use {
            if (!it.isSuccessful) throw ResolveException("O servidor respondeu ${it.code} para esse endereço.")
            val type = it.header("Content-Type").orEmpty().substringBefore(';').trim()
            if (!type.startsWith("audio/") && !type.startsWith("video/")) {
                throw ResolveException("Esse endereço não devolve um arquivo de áudio (veio \"$type\").")
            }
            if (type.contains("webm")) {
                throw ResolveException("A pasta de músicas do Android não aceita arquivos webm.")
            }
            return RemoteAudio(
                streamUrl = url,
                title = url.substringAfterLast('/').substringBefore('?').substringBeforeLast('.').ifBlank { "audio" },
                durationMs = 0L,
                mimeType = if (type.startsWith("video/mp4")) "audio/mp4" else type,
                bitrateKbps = null,
                sourceUrl = url,
            )
        }
    }
}

/**
 * O stream só de áudio de um vídeo do YouTube, via NewPipeExtractor. Sem
 * transcodificação: o arquivo entra na pasta com a qualidade com que saiu.
 *
 * Baixar do YouTube contraria os Termos de Serviço dele; num app pessoal distribuído
 * por APK isso não impede nada, mas fecha a porta da Play Store enquanto isto existir.
 */
class YouTubeResolver(private val client: OkHttpClient) : MediaResolver {

    override fun handles(url: String): Boolean = YOUTUBE_HOSTS.any { url.contains(it, ignoreCase = true) }

    override fun resolve(url: String): RemoteAudio {
        ensureInitialized()

        val info = runCatching { StreamInfo.getInfo(ServiceList.YouTube, url) }
            .getOrElse {
                Log.e(TAG, "Extração falhou para $url", it)
                throw ResolveException(
                    "Não consegui ler esse link do YouTube. Isso costuma acontecer quando o " +
                        "YouTube muda o player. Tente colar a URL direta do arquivo de áudio.",
                    it,
                )
            }

        val candidates = info.audioStreams.orEmpty().filterNotNull()
            // Só o que dá para baixar num GET: DASH e HLS são pedaços, não um arquivo.
            .filter { it.deliveryMethod == DeliveryMethod.PROGRESSIVE_HTTP }
        if (candidates.isEmpty()) throw ResolveException("Esse vídeo não expôs nenhuma faixa só de áudio.")

        val best = candidates
            .mapNotNull { stream ->
                val mime = stream.format?.mimeType ?: return@mapNotNull null
                val rank = STORABLE_MIMES.indexOf(mime)
                if (rank < 0) null else Scored(stream, rank)
            }
            // Formato primeiro, bitrate depois.
            .minWithOrNull(compareBy<Scored>({ it.rank }, { -it.stream.averageBitrate }))
            ?.stream
            ?: throw ResolveException(
                "Esse vídeo só oferece áudio em formatos que a pasta de músicas do Android " +
                    "não aceita. Tente outro vídeo.",
            )

        return RemoteAudio(
            streamUrl = best.content.takeIf { !it.isNullOrBlank() }
                ?: throw ResolveException("A faixa de áudio veio vazia."),
            title = info.name ?: "audio",
            durationMs = info.duration * 1000L,
            mimeType = best.format?.mimeType ?: "audio/mp4",
            bitrateKbps = best.averageBitrate.takeIf { it > 0 },
            sourceUrl = url,
        )
    }

    private fun ensureInitialized() {
        if (initialized) return
        synchronized(this) {
            if (initialized) return
            NewPipe.init(OkHttpDownloader(client))
            initialized = true
        }
    }

    private class Scored(val stream: AudioStream, val rank: Int)

    private companion object {
        const val TAG = "YouTubeResolver"
        @Volatile var initialized = false
        val YOUTUBE_HOSTS = listOf("youtube.com", "youtu.be", "youtube-nocookie.com")

        /**
         * O que o MediaStore aceita na coleção de áudio, em ordem de preferência.
         * Verificado no aparelho no V1: `audio/webm` (o Opus do YouTube) é recusado.
         */
        val STORABLE_MIMES = listOf("audio/mp4", "audio/mpeg", "audio/ogg")
    }
}

/** Ponte entre o `Downloader` do NewPipe e o OkHttp. */
private class OkHttpDownloader(private val client: OkHttpClient) : Downloader() {

    override fun execute(request: NpRequest): NpResponse {
        val builder = Request.Builder().url(request.url())
        request.headers().forEach { (name, values) -> values.forEach { builder.addHeader(name, it) } }
        val body = request.dataToSend()?.toRequestBody()
        builder.method(request.httpMethod(), body)

        client.newCall(builder.build()).execute().use { response ->
            return NpResponse(
                response.code,
                response.message,
                response.headers.toMultimap(),
                response.body?.string(),
                response.request.url.toString(),
            )
        }
    }
}

/** Os resolvedores, do mais específico ao que aceita qualquer `http`. */
class MediaResolvers(client: OkHttpClient = defaultClient()) {

    private val resolvers = listOf(YouTubeResolver(client), DirectUrlResolver(client))

    fun resolve(url: String): RemoteAudio {
        val trimmed = url.trim()
        if (trimmed.isBlank()) throw ResolveException("Cole um endereço primeiro.")
        val resolver = resolvers.firstOrNull { it.handles(trimmed) }
            ?: throw ResolveException("Não reconheci esse endereço. Ele começa com http?")
        return resolver.resolve(trimmed)
    }

    companion object {
        fun defaultClient(): OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(60, TimeUnit.SECONDS)
            .build()
    }
}
