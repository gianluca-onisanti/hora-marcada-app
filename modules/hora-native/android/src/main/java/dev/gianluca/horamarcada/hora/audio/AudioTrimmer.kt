package dev.gianluca.horamarcada.hora.audio

import android.content.Context
import android.net.Uri
import android.util.Log
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.transformer.Composition
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.io.File
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/**
 * Recorta um trecho de áudio para um arquivo **novo**, com o `Transformer` do Media3.
 * Porte do Alvorada.
 *
 * O original nunca é destruído: errar o ponto de corte em cima do único arquivo que
 * você tem seria um jeito bobo de perder um som que deu trabalho para achar.
 */
class AudioTrimmer(private val context: Context, private val store: AudioLibraryStore) {

    /** Grava `[startMs, endMs)` de [source] na biblioteca e devolve a URI nova. */
    suspend fun trim(source: Uri, startMs: Long, endMs: Long, displayName: String): Uri =
        withContext(Dispatchers.IO) {
            require(endMs > startMs) { "O fim do corte precisa vir depois do começo." }

            // O Transformer escreve em caminho de arquivo, não em `content://`.
            val staging = File(context.cacheDir, "trim-${System.currentTimeMillis()}.m4a")
            try {
                runTransformer(source, startMs, endMs, staging)
                val name = if (displayName.endsWith(".m4a", ignoreCase = true)) displayName else "$displayName.m4a"
                val target = store.createPending(name, "audio/mp4")
                val output = store.openOutput(target)
                    ?: throw IllegalStateException("Não consegui abrir o corte para escrita.")
                output.use { sink -> staging.inputStream().use { it.copyTo(sink) } }
                store.publish(target)
                store.sourceOf(source)?.let { (url, title) -> store.recordSource(target, url, title) }
                Log.i(TAG, "Corte gravado: $name ($startMs..$endMs)")
                target
            } finally {
                staging.delete()
            }
        }

    /**
     * Saída sempre em AAC/m4a: transmuxa quando a origem já é AAC (sem perda) e
     * reencoda MP3 ou Ogg, que o contêiner MP4 do Transformer não carrega. O Transformer
     * precisa ser criado e disparado numa thread com Looper — a principal serve.
     */
    private suspend fun runTransformer(source: Uri, startMs: Long, endMs: Long, output: File) =
        withContext(Dispatchers.Main) {
            suspendCancellableCoroutine { continuation ->
                val item = MediaItem.Builder()
                    .setUri(source)
                    .setClippingConfiguration(
                        MediaItem.ClippingConfiguration.Builder()
                            .setStartPositionMs(startMs)
                            .setEndPositionMs(endMs)
                            .build()
                    )
                    .build()

                val transformer = Transformer.Builder(context)
                    .setAudioMimeType(MimeTypes.AUDIO_AAC)
                    .addListener(object : Transformer.Listener {
                        override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                            if (continuation.isActive) continuation.resume(Unit)
                        }

                        override fun onError(
                            composition: Composition,
                            exportResult: ExportResult,
                            exportException: ExportException,
                        ) {
                            if (continuation.isActive) {
                                continuation.resumeWithException(
                                    IllegalStateException(
                                        "Não consegui recortar esse arquivo: ${exportException.message}",
                                        exportException,
                                    )
                                )
                            }
                        }
                    })
                    .build()

                continuation.invokeOnCancellation { transformer.cancel() }
                transformer.start(item, output.absolutePath)
            }
        }

    private companion object {
        const val TAG = "AudioTrimmer"
    }
}
