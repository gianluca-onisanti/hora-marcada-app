package dev.gianluca.horamarcada.hora.audio

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import android.util.Log
import org.json.JSONObject
import java.io.OutputStream

/** Um arquivo da pasta, como o MediaStore o conhece. */
data class LibraryFile(
    val uri: Uri,
    val displayName: String,
    val durationMs: Long,
    val sizeBytes: Long,
    val addedAt: Long,
)

/** A pasta recusou o arquivo, e por quê — em português, para ir direto à tela. */
class LibraryWriteException(message: String, cause: Throwable? = null) : Exception(message, cause)

/**
 * Dono de `Music/HoraMarcada/`. Porte do Alvorada.
 *
 * Pasta pública de propósito: o arquivo sobrevive à desinstalação e dá para alimentar
 * a pasta pelo gerenciador de arquivos. O risco — alguém apagar o arquivo — já tem rede:
 * o despertador cai no som padrão, e a lista avisa quem perdeu o áudio.
 */
class AudioLibraryStore(private val context: Context) {

    private val collection: Uri
        get() = MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)

    private val provenance = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /**
     * Cria a entrada pendente (`IS_PENDING = 1`): invisível para os outros apps até
     * [publish], para nenhum player achar um arquivo pela metade.
     */
    fun createPending(displayName: String, mimeType: String): Uri {
        val values = ContentValues().apply {
            put(MediaStore.Audio.Media.DISPLAY_NAME, sanitizeName(displayName))
            put(MediaStore.Audio.Media.MIME_TYPE, mimeType)
            put(MediaStore.Audio.Media.RELATIVE_PATH, RELATIVE_PATH)
            put(MediaStore.Audio.Media.IS_PENDING, 1)
        }
        val inserted = runCatching { context.contentResolver.insert(collection, values) }
            .getOrElse { failure ->
                Log.e(TAG, "Não consegui criar $displayName", failure)
                throw LibraryWriteException(explain(failure, mimeType), failure)
            }
        return inserted ?: throw LibraryWriteException("A pasta $FOLDER_LABEL recusou o arquivo, sem dizer o motivo.")
    }

    /** O caso que já apareceu na prática: `Unsupported MIME type audio/webm`. */
    private fun explain(failure: Throwable, mimeType: String): String {
        val raw = failure.message.orEmpty()
        return when {
            raw.contains("Unsupported MIME type", ignoreCase = true) ->
                "A pasta de músicas do Android não aceita arquivos $mimeType."
            raw.isNotBlank() -> "O sistema recusou o arquivo: $raw"
            else -> "O sistema recusou a criação do arquivo."
        }
    }

    fun openOutput(uri: Uri): OutputStream? =
        runCatching { context.contentResolver.openOutputStream(uri) }.getOrNull()

    fun publish(uri: Uri) {
        runCatching {
            context.contentResolver.update(
                uri,
                ContentValues().apply { put(MediaStore.Audio.Media.IS_PENDING, 0) },
                null,
                null,
            )
        }.onFailure { Log.e(TAG, "Não consegui publicar $uri", it) }
    }

    /**
     * Tudo que está na pasta, mais recente primeiro. Consulta o MediaStore e não um
     * índice nosso: um MP3 largado ali pelo gerenciador de arquivos tem que aparecer.
     */
    fun list(): List<LibraryFile> {
        val projection = arrayOf(
            MediaStore.Audio.Media._ID,
            MediaStore.Audio.Media.DISPLAY_NAME,
            MediaStore.Audio.Media.DURATION,
            MediaStore.Audio.Media.SIZE,
            MediaStore.Audio.Media.DATE_ADDED,
        )
        return runCatching {
            context.contentResolver.query(
                collection,
                projection,
                "${MediaStore.Audio.Media.RELATIVE_PATH} LIKE ?",
                arrayOf("$RELATIVE_PATH%"),
                "${MediaStore.Audio.Media.DATE_ADDED} DESC",
            )?.use { cursor ->
                val idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID)
                val nameCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DISPLAY_NAME)
                val durCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION)
                val sizeCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.SIZE)
                val dateCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DATE_ADDED)
                buildList {
                    while (cursor.moveToNext()) {
                        add(
                            LibraryFile(
                                uri = ContentUris.withAppendedId(collection, cursor.getLong(idCol)),
                                displayName = cursor.getString(nameCol) ?: "sem nome",
                                durationMs = cursor.getLong(durCol),
                                sizeBytes = cursor.getLong(sizeCol),
                                // DATE_ADDED vem em segundos.
                                addedAt = cursor.getLong(dateCol) * 1000L,
                            )
                        )
                    }
                }
            }.orEmpty()
        }.onFailure { Log.e(TAG, "Não consegui listar a biblioteca", it) }
            .getOrDefault(emptyList())
    }

    fun delete(uri: Uri): Boolean {
        val deleted = runCatching { context.contentResolver.delete(uri, null, null) > 0 }.getOrDefault(false)
        if (deleted) provenance.edit().remove(uri.toString()).apply()
        return deleted
    }

    /**
     * Troca o nome preservando a extensão: o MediaStore confere que ela combina com o
     * `MIME_TYPE` gravado, e recusa um `.m4a` renomeado para `.mp3`.
     */
    fun rename(uri: Uri, baseName: String): String {
        val current = displayNameOf(uri) ?: throw LibraryWriteException("Não achei esse arquivo na pasta.")
        val extension = current.substringAfterLast('.', "")
        val clean = baseName.trim().removeSuffix(".$extension").trim()
        if (clean.isBlank()) throw LibraryWriteException("O nome não pode ficar vazio.")
        val target = sanitizeName(if (extension.isBlank()) clean else "$clean.$extension")

        val changed = runCatching {
            context.contentResolver.update(
                uri,
                ContentValues().apply { put(MediaStore.Audio.Media.DISPLAY_NAME, target) },
                null,
                null,
            )
        }.getOrElse { failure ->
            Log.e(TAG, "Não consegui renomear $current", failure)
            throw LibraryWriteException(explain(failure, "com esse nome"), failure)
        }
        if (changed <= 0) throw LibraryWriteException("O sistema não aceitou o nome novo.")
        return target
    }

    fun displayNameOf(uri: Uri): String? = runCatching {
        context.contentResolver.query(uri, arrayOf(MediaStore.Audio.Media.DISPLAY_NAME), null, null, null)
            ?.use { if (it.moveToFirst()) it.getString(0) else null }
    }.getOrNull()

    /** `true` se o arquivo existe e este app consegue lê-lo — o que o despertador precisa. */
    fun isPlayable(uri: Uri): Boolean = runCatching {
        context.contentResolver.openFileDescriptor(uri, "r")?.use { true } ?: false
    }.getOrDefault(false)

    // ------------------------------------------------------------- procedência

    /** De onde um download veio. Mora aqui, junto do arquivo, e não no banco do JS. */
    fun recordSource(uri: Uri, sourceUrl: String, sourceTitle: String) {
        val o = JSONObject().put("sourceUrl", sourceUrl).put("sourceTitle", sourceTitle)
        provenance.edit().putString(uri.toString(), o.toString()).apply()
    }

    fun sourceOf(uri: Uri): Pair<String, String>? {
        val raw = provenance.getString(uri.toString(), null) ?: return null
        return runCatching {
            val o = JSONObject(raw)
            o.optString("sourceUrl") to o.optString("sourceTitle")
        }.getOrNull()
    }

    companion object {
        const val FOLDER = "HoraMarcada"
        val RELATIVE_PATH = "${Environment.DIRECTORY_MUSIC}/$FOLDER/"
        val FOLDER_LABEL = "${Environment.DIRECTORY_MUSIC}/$FOLDER"
        private const val TAG = "AudioLibraryStore"
        private const val PREFS = "hora_audio_sources"

        /** O nome que o arquivo vai ter de verdade, depois de o MediaStore aceitar. */
        fun sanitizeName(raw: String): String =
            raw.replace(Regex("""[\\/:*?"<>|]"""), "_").trim().take(120).ifBlank { "audio" }
    }
}
