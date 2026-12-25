package dev.gianluca.horamarcada.hora

import android.content.Context
import android.media.RingtoneManager
import android.net.Uri
import dev.gianluca.horamarcada.hora.alarm.AlarmScheduler
import dev.gianluca.horamarcada.hora.alarm.AlarmService
import dev.gianluca.horamarcada.hora.alarm.AlarmSpec
import dev.gianluca.horamarcada.hora.alarm.ScheduleResult
import dev.gianluca.horamarcada.hora.alarm.HoraEvents
import dev.gianluca.horamarcada.hora.audio.AudioDownloadWorker
import dev.gianluca.horamarcada.hora.audio.AudioLibraryStore
import dev.gianluca.horamarcada.hora.audio.AudioPreview
import dev.gianluca.horamarcada.hora.audio.AudioTrimmer
import dev.gianluca.horamarcada.hora.audio.DownloadEvents
import dev.gianluca.horamarcada.hora.audio.MediaResolvers
import dev.gianluca.horamarcada.hora.audio.WaveformExtractor
import dev.gianluca.horamarcada.hora.diagnostics.SystemChecks
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray

/** Erro com a mensagem que vai direto para a tela, sem o nome da classe na frente. */
private class HoraException(message: String, cause: Throwable? = null) :
    CodedException("ERR_HORA", message, cause)

/**
 * A ponte entre o JS e tudo o que precisa rodar com o app fechado: agendar e tocar
 * despertadores, baixar, recortar e tocar áudio, e conferir o que o sistema permite.
 *
 * O JS é dono dos dados (SQLite); o motor guarda só um retrato do que precisa para
 * tocar, que o JS empurra por [syncAlarms] a cada escrita.
 */
class HoraNativeModule : Module() {

    private val context: Context
        get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

    private val scheduler by lazy { AlarmScheduler(context) }
    private val library by lazy { AudioLibraryStore(context) }
    private val waveforms by lazy { WaveformExtractor(context) }
    private val resolvers by lazy { MediaResolvers() }

    override fun definition() = ModuleDefinition {
        Name("HoraNative")

        Events("onChange", "onDownload", "onPreview")

        OnStartObserving {
            HoraEvents.listener = { kind -> sendEvent("onChange", mapOf("kind" to kind)) }
            DownloadEvents.listener = { body -> sendEvent("onDownload", body) }
            AudioPreview.onStopped = { sendEvent("onPreview", mapOf("playing" to false)) }
            AudioPreview.onPosition = { ms -> sendEvent("onPreview", mapOf("playing" to true, "positionMs" to ms.toDouble())) }
        }

        OnStopObserving {
            HoraEvents.listener = null
            DownloadEvents.listener = null
            AudioPreview.onStopped = null
            AudioPreview.onPosition = null
        }

        OnDestroy {
            AudioPreview.stop()
        }

        Function("ping") { "ok" }

        // ------------------------------------------------------------ despertadores

        Function("syncAlarms") { json: String ->
            val array = JSONArray(json)
            val alarms = (0 until array.length()).map { AlarmSpec.fromJson(array.getJSONObject(it)) }
            scheduler.sync(alarms).map(::resultMap)
        }

        Function("rescheduleAll") {
            scheduler.rescheduleAll().map(::resultMap)
        }

        Function("consumeChanges") {
            scheduler.store.drainChanges()
        }

        Function("snoozes") {
            scheduler.store.snoozes().values.map {
                mapOf(
                    "alarmId" to it.alarmId.toDouble(),
                    "until" to it.until.toDouble(),
                    "snoozesUsed" to it.snoozesUsed,
                    "ringIndex" to it.ringIndex,
                )
            }
        }

        Function("cancelSnooze") { alarmId: Long ->
            scheduler.dropSnooze(alarmId)
            scheduler.consumeIfSpent(alarmId)
        }

        Function("ringingAlarmId") {
            AlarmService.ringingAlarmIds().firstOrNull()?.toDouble()
        }

        Function("testAlarm") { delaySeconds: Int ->
            scheduler.scheduleTest(delaySeconds.coerceIn(1, 600)).toDouble()
        }

        Function("systemChecks") {
            SystemChecks.run(context)
        }

        Function("openSetting") { kind: String ->
            SystemChecks.open(context, kind)
        }

        Function("systemSounds") {
            systemSounds()
        }

        // -------------------------------------------------------------------- áudio

        Function("libraryFolder") { AudioLibraryStore.FOLDER_LABEL }

        AsyncFunction("resolveUrl") Coroutine { url: String ->
            withContext(Dispatchers.IO) {
                try {
                    resolvers.resolve(url).toMap()
                } catch (e: Throwable) {
                    throw HoraException(e.message ?: "Não consegui ler esse endereço.", e)
                }
            }
        }

        Function("startDownload") { streamUrl: String, fileName: String, mimeType: String, sourceUrl: String, sourceTitle: String ->
            AudioDownloadWorker.enqueue(context, streamUrl, fileName, mimeType, sourceUrl, sourceTitle).toString()
        }

        AsyncFunction("downloadStatus") Coroutine { id: String ->
            withContext(Dispatchers.IO) { AudioDownloadWorker.status(context, id) }
        }

        Function("cancelDownload") { id: String ->
            AudioDownloadWorker.cancel(context, id)
        }

        AsyncFunction("listLibrary") Coroutine { ->
            withContext(Dispatchers.IO) {
                library.list().map { file ->
                    val source = library.sourceOf(file.uri)
                    mapOf(
                        "uri" to file.uri.toString(),
                        "name" to file.displayName,
                        "durationMs" to file.durationMs.toDouble(),
                        "sizeBytes" to file.sizeBytes.toDouble(),
                        "addedAt" to file.addedAt.toDouble(),
                        "sourceUrl" to source?.first?.ifBlank { null },
                        "sourceTitle" to source?.second?.ifBlank { null },
                    )
                }
            }
        }

        AsyncFunction("waveform") Coroutine { uri: String, buckets: Int ->
            waveforms.peaks(Uri.parse(uri), buckets.coerceIn(16, 2000)).map { it.toDouble() }
        }

        AsyncFunction("previewPlay") Coroutine { uri: String, fromMs: Double, toMs: Double?, loop: Boolean ->
            withContext(Dispatchers.Main) {
                AudioPreview.play(context, Uri.parse(uri), fromMs.toLong(), toMs?.toLong(), loop)
            }
        }

        Function("previewStop") {
            AudioPreview.stop()
        }

        AsyncFunction("trim") Coroutine { uri: String, startMs: Double, endMs: Double, name: String ->
            try {
                val created = AudioTrimmer(context, library).trim(Uri.parse(uri), startMs.toLong(), endMs.toLong(), name)
                mapOf("uri" to created.toString(), "name" to (library.displayNameOf(created) ?: name))
            } catch (e: Throwable) {
                throw HoraException(e.message ?: "Não consegui recortar.", e)
            }
        }

        AsyncFunction("renameAudio") Coroutine { uri: String, name: String ->
            withContext(Dispatchers.IO) {
                try {
                    library.rename(Uri.parse(uri), name)
                } catch (e: Throwable) {
                    throw HoraException(e.message ?: "Não consegui renomear.", e)
                }
            }
        }

        AsyncFunction("deleteAudio") Coroutine { uri: String ->
            withContext(Dispatchers.IO) {
                try {
                    library.delete(Uri.parse(uri))
                } catch (e: SecurityException) {
                    // Arquivo de outra instalação ou copiado por outro app: o Android só
                    // deixa apagar com uma confirmação que este app não pede.
                    throw HoraException(
                        "Esse arquivo não foi criado por esta instalação do app. Apague pelo gerenciador de arquivos.",
                        e,
                    )
                }
            }
        }

        AsyncFunction("checkSounds") Coroutine { uris: List<String> ->
            withContext(Dispatchers.IO) {
                uris.associateWith { library.isPlayable(Uri.parse(it)) }
            }
        }
    }

    private fun resultMap(r: ScheduleResult): Map<String, Any?> = mapOf(
        "alarmId" to r.alarmId.toDouble(),
        "nextFireAt" to r.nextFireAt?.toDouble(),
        "ringIndex" to r.ringIndex,
        "skippedAt" to r.skippedAt?.toDouble(),
    )

    /** Os sons de alarme que vêm com o aparelho, para o seletor. */
    private fun systemSounds(): List<Map<String, String>> {
        val manager = RingtoneManager(context).apply { setType(RingtoneManager.TYPE_ALARM) }
        val cursor = runCatching { manager.cursor }.getOrNull() ?: return emptyList()
        return buildList {
            while (cursor.moveToNext()) {
                val title = cursor.getString(RingtoneManager.TITLE_COLUMN_INDEX) ?: continue
                val uri = manager.getRingtoneUri(cursor.position)?.toString() ?: continue
                add(mapOf("uri" to uri, "title" to title))
            }
        }
    }
}
