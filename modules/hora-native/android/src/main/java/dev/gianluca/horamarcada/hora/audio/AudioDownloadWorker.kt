package dev.gianluca.horamarcada.hora.audio

import android.app.Notification
import android.content.Context
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.ForegroundInfo
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import dev.gianluca.horamarcada.hora.R
import dev.gianluca.horamarcada.hora.alarm.Notifications
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Request
import java.util.UUID

/**
 * Avisa o JS do andamento de um download. O worker roda no mesmo processo do app, então
 * basta um ponto de encontro estático; o módulo pendura o envio do evento aqui.
 */
object DownloadEvents {
    @Volatile var listener: ((Map<String, Any?>) -> Unit)? = null

    fun emit(body: Map<String, Any?>) {
        runCatching { listener?.invoke(body) }
    }
}

/**
 * Baixa um áudio já resolvido para `Music/HoraMarcada/`. Porte do Alvorada.
 *
 * No WorkManager, e não numa corrotina da tela: um download não pode morrer porque o
 * usuário trocou de app no meio — que é o que acontece numa rede ruim.
 */
class AudioDownloadWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val streamUrl = inputData.getString(KEY_STREAM_URL) ?: return@withContext Result.failure()
        val name = inputData.getString(KEY_NAME) ?: "audio"
        val mime = inputData.getString(KEY_MIME) ?: "audio/mp4"
        val sourceUrl = inputData.getString(KEY_SOURCE_URL).orEmpty()
        val sourceTitle = inputData.getString(KEY_SOURCE_TITLE).orEmpty()
        val store = AudioLibraryStore(applicationContext)
        val workId = id.toString()

        Notifications.ensureChannels(applicationContext)
        runCatching { setForeground(foregroundInfo(name, 0)) }
            .onFailure { Log.w(TAG, "Sem foreground para o download; seguindo assim mesmo", it) }
        emit(workId, "running", 0)

        val target = runCatching { store.createPending(name, mime) }.getOrElse { failure ->
            val message = failure.message ?: "Não consegui criar o arquivo."
            emit(workId, "failed", null, error = message)
            return@withContext Result.failure(workDataOf(KEY_ERROR to message))
        }

        runCatching { download(workId, streamUrl, target, store, name) }.fold(
            onSuccess = {
                store.publish(target)
                store.recordSource(target, sourceUrl, sourceTitle)
                Log.i(TAG, "Baixado: $name")
                emit(workId, "succeeded", 100, uri = target.toString())
                Result.success(workDataOf(KEY_RESULT_URI to target.toString()))
            },
            onFailure = { failure ->
                // Um pendente vazio ficaria invisível para sempre, ocupando espaço.
                store.delete(target)
                Log.e(TAG, "Download falhou: $name", failure)
                val message = failure.message ?: "O download falhou."
                emit(workId, "failed", null, error = message)
                Result.failure(workDataOf(KEY_ERROR to message))
            },
        )
    }

    private suspend fun download(workId: String, streamUrl: String, target: Uri, store: AudioLibraryStore, name: String) {
        val client = MediaResolvers.defaultClient()
        client.newCall(Request.Builder().url(streamUrl).build()).execute().use { response ->
            if (!response.isSuccessful) throw IllegalStateException("O servidor respondeu ${response.code}.")
            val body = response.body ?: throw IllegalStateException("A resposta veio vazia.")
            val total = body.contentLength()
            val output = store.openOutput(target)
                ?: throw IllegalStateException("Não consegui abrir o arquivo para escrita.")

            output.use { sink ->
                body.byteStream().use { source ->
                    val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
                    var copied = 0L
                    var lastReported = -1
                    while (true) {
                        if (isStopped) throw IllegalStateException("Download cancelado.")
                        val read = source.read(buffer)
                        if (read == -1) break
                        sink.write(buffer, 0, read)
                        copied += read
                        if (total > 0) {
                            val percent = ((copied * 100) / total).toInt()
                            // Só quando muda: progresso e notificação são IPC.
                            if (percent != lastReported) {
                                lastReported = percent
                                setProgress(workDataOf(KEY_PROGRESS to percent))
                                runCatching { setForeground(foregroundInfo(name, percent)) }
                                emit(workId, "running", percent)
                            }
                        }
                    }
                }
            }
        }
    }

    private fun emit(workId: String, state: String, progress: Int?, uri: String? = null, error: String? = null) {
        DownloadEvents.emit(
            mapOf("id" to workId, "state" to state, "progress" to progress, "uri" to uri, "error" to error)
        )
    }

    private fun foregroundInfo(name: String, percent: Int): ForegroundInfo {
        val notification: Notification = Notification.Builder(applicationContext, Notifications.CHANNEL_DOWNLOAD)
            .setContentTitle("Baixando áudio")
            .setContentText(name)
            .setSmallIcon(R.drawable.hora_ic_download)
            .setProgress(100, percent, percent == 0)
            .setOngoing(true)
            .build()
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ForegroundInfo(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            ForegroundInfo(NOTIFICATION_ID, notification)
        }
    }

    companion object {
        const val KEY_STREAM_URL = "streamUrl"
        const val KEY_NAME = "name"
        const val KEY_MIME = "mime"
        const val KEY_SOURCE_URL = "sourceUrl"
        const val KEY_SOURCE_TITLE = "sourceTitle"
        const val KEY_PROGRESS = "progress"
        const val KEY_RESULT_URI = "resultUri"
        const val KEY_ERROR = "error"

        private const val TAG = "AudioDownloadWorker"
        private const val NOTIFICATION_ID = 4801

        /**
         * Nome único: dois downloads disputariam a mesma notificação. Mas quem acompanha
         * deve olhar pelo **id** devolvido — o histórico do WorkManager guarda a execução
         * anterior sob o nome, e ler por ele mostrava o erro da vez passada.
         */
        private const val WORK_NAME = "audio-download"

        fun enqueue(
            context: Context,
            streamUrl: String,
            fileName: String,
            mimeType: String,
            sourceUrl: String,
            sourceTitle: String,
        ): UUID {
            val request = OneTimeWorkRequestBuilder<AudioDownloadWorker>()
                .setInputData(
                    workDataOf(
                        KEY_STREAM_URL to streamUrl,
                        KEY_NAME to fileName,
                        KEY_MIME to mimeType,
                        KEY_SOURCE_URL to sourceUrl,
                        KEY_SOURCE_TITLE to sourceTitle,
                    )
                )
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(WORK_NAME, ExistingWorkPolicy.REPLACE, request)
            return request.id
        }

        /** Para a tela que reabre no meio de um download e precisa saber onde ele está. */
        fun status(context: Context, id: String): Map<String, Any?> {
            val info = runCatching {
                WorkManager.getInstance(context).getWorkInfoById(UUID.fromString(id)).get()
            }.getOrNull() ?: return mapOf("id" to id, "state" to "unknown")

            val state = when (info.state) {
                WorkInfo.State.SUCCEEDED -> "succeeded"
                WorkInfo.State.FAILED, WorkInfo.State.CANCELLED -> "failed"
                WorkInfo.State.RUNNING -> "running"
                else -> "queued"
            }
            val output: Data = info.outputData
            return mapOf(
                "id" to id,
                "state" to state,
                "progress" to info.progress.getInt(KEY_PROGRESS, 0),
                "uri" to output.getString(KEY_RESULT_URI),
                "error" to output.getString(KEY_ERROR),
            )
        }

        fun cancel(context: Context, id: String) {
            runCatching { WorkManager.getInstance(context).cancelWorkById(UUID.fromString(id)) }
        }
    }
}
