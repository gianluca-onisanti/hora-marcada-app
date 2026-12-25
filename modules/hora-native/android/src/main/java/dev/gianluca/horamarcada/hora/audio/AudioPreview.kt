package dev.gianluca.horamarcada.hora.audio

import android.content.Context
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log

/**
 * Pré-escuta: o trecho escolhido no recorte, em loop, ou alguns segundos de um som no
 * seletor. No volume de mídia, e não no de alarme — é para ouvir com o app aberto,
 * não para acordar a casa.
 *
 * O loop é feito à mão (volta ao início quando passa do fim), porque o `MediaPlayer`
 * só sabe repetir o arquivo inteiro. Tudo aqui roda na thread principal.
 */
object AudioPreview {

    private const val TAG = "AudioPreview"
    private const val POLL_MS = 40L

    private val handler = Handler(Looper.getMainLooper())
    private var player: MediaPlayer? = null
    private var startMs = 0L
    private var endMs: Long? = null
    private var loop = false

    /** Callback com a posição atual, para a tela mover o cursor. */
    @Volatile var onPosition: ((Long) -> Unit)? = null
    @Volatile var onStopped: (() -> Unit)? = null

    private val watcher = object : Runnable {
        override fun run() {
            val p = player ?: return
            val position = runCatching { p.currentPosition.toLong() }.getOrDefault(0L)
            val end = endMs
            if (end != null && position >= end) {
                if (loop) {
                    seek(p, startMs)
                } else {
                    stopNow()
                    return
                }
            }
            onPosition?.invoke(position)
            handler.postDelayed(this, POLL_MS)
        }
    }

    /** Chamar na thread principal. Devolve `false` se o arquivo não tocou. */
    fun play(context: Context, uri: Uri, fromMs: Long, toMs: Long?, looping: Boolean): Boolean {
        stopNow()
        startMs = fromMs.coerceAtLeast(0L)
        endMs = toMs
        loop = looping
        return try {
            player = MediaPlayer().apply {
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build()
                )
                setDataSource(context.applicationContext, uri)
                setOnCompletionListener { finished ->
                    if (loop) {
                        seek(finished, startMs)
                        finished.start()
                    } else {
                        stopNow()
                    }
                }
                prepare()
                seek(this, startMs)
                start()
            }
            handler.post(watcher)
            true
        } catch (e: Exception) {
            Log.e(TAG, "Não consegui tocar $uri", e)
            stopNow()
            false
        }
    }

    fun stop() {
        handler.post { stopNow() }
    }

    private fun stopNow() {
        handler.removeCallbacks(watcher)
        val p = player ?: return
        player = null
        runCatching {
            if (p.isPlaying) p.stop()
            p.release()
        }
        onStopped?.invoke()
    }

    private fun seek(p: MediaPlayer, ms: Long) {
        runCatching { p.seekTo(ms, MediaPlayer.SEEK_CLOSEST) }
    }
}
