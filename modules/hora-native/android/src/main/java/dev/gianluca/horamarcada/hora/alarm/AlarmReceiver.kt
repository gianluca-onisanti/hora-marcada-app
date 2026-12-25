package dev.gianluca.horamarcada.hora.alarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * Recebe o disparo do `AlarmManager` e passa adiante, sem nada pesado: um receiver tem
 * segundos de vida. Receber um alarme exato põe o app numa allowlist temporária que
 * autoriza justamente subir um serviço em foreground a partir do background.
 */
class AlarmReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val mode = intent.getStringExtra(AlarmContract.EXTRA_MODE) ?: AlarmMode.WAKE.name
        val alarmId = intent.getLongExtra(AlarmContract.EXTRA_ALARM_ID, AlarmContract.NO_ID)
        Log.i(TAG, "Disparo recebido: mode=$mode alarmId=$alarmId")

        val service = Intent(context, AlarmService::class.java).apply {
            action = AlarmContract.ACTION_FIRE
            putExtras(intent)
        }
        context.startForegroundService(service)
    }

    private companion object {
        const val TAG = "AlarmReceiver"
    }
}
