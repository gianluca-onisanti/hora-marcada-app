package dev.gianluca.horamarcada.hora.alarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * Reconstrói o agendamento depois do que apaga os `PendingIntent`: reboot, atualização
 * do app, mudança de fuso e ajuste manual do relógio. Sem isto, reiniciar o celular
 * deixaria todos os despertadores mortos sem dar sinal até a hora errada.
 *
 * Não depende do JS: o retrato dos despertadores mora no próprio motor.
 */
class BootReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        Log.i(TAG, "Reagendando após $action")
        val pending = goAsync()
        Thread {
            try {
                AlarmScheduler(context.applicationContext).rescheduleAll()
            } catch (e: Exception) {
                Log.e(TAG, "Falha ao reagendar após $action", e)
            } finally {
                pending.finish()
            }
        }.start()
    }

    private companion object {
        const val TAG = "BootReceiver"
    }
}
