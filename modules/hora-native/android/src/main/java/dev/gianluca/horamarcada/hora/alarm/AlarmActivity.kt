package dev.gianluca.horamarcada.hora.alarm

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.window.OnBackInvokedDispatcher
import dev.gianluca.horamarcada.hora.R
import dev.gianluca.horamarcada.hora.core.RingSession
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/**
 * A tela que aparece quando o despertador toca, por cima do bloqueio.
 *
 * Nativa e sem React de propósito: às 6h com o app morto, subir o JS inteiro só para
 * mostrar dois botões custaria segundos de som sem ter onde tocar para calar. Views
 * simples, montadas em código, abrem na hora.
 */
class AlarmActivity : Activity() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var observer: Job? = null
    private val clockHandler = Handler(Looper.getMainLooper())

    private lateinit var clock: TextView
    private lateinit var title: TextView
    private lateinit var others: TextView
    private lateinit var subtitle: TextView
    private lateinit var snooze: TextView
    private lateinit var dismiss: TextView

    private val tick = object : Runnable {
        override fun run() {
            clock.text = LocalTime.now().format(CLOCK)
            // O rótulo da soneca depende da hora ("Soneca até 6:40" aparece quando o
            // próximo horário fica perto): refeito junto com o relógio.
            AlarmService.state.value?.let(::renderSnooze)
            clockHandler.postDelayed(this, 1_000L)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        showOverLockScreen()
        setContentView(buildLayout())

        // Voltar não desliga despertador: sair exige uma decisão explícita.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT,
            ) { /* intencionalmente vazio */ }
        }

        observer = scope.launch {
            AlarmService.state.collect { state ->
                if (state == null) {
                    finish()
                } else {
                    render(state)
                }
            }
        }
    }

    @Deprecated("Ainda é o caminho abaixo do Android 13.")
    override fun onBackPressed() {
        // Intencionalmente vazio: ver onCreate.
    }

    override fun onResume() {
        super.onResume()
        clockHandler.post(tick)
    }

    override fun onPause() {
        clockHandler.removeCallbacks(tick)
        super.onPause()
    }

    override fun onDestroy() {
        observer?.cancel()
        scope.cancel()
        super.onDestroy()
    }

    private fun render(session: RingSession) {
        title.text = session.title
        others.text = session.others.joinToString(prefix = "+ ", separator = ", ")
        others.visibility = if (session.others.isEmpty()) View.GONE else View.VISIBLE
        subtitle.text = session.subtitle.orEmpty()
        subtitle.visibility = if (session.subtitle.isNullOrBlank()) View.GONE else View.VISIBLE
        renderSnooze(session)
        dismiss.text = when {
            session.isTest -> "Encerrar teste"
            session.entries.size > 1 -> "Desligar todos"
            else -> "Desligar"
        }
    }

    private fun renderSnooze(session: RingSession) {
        val label = session.snoozeLabel(System.currentTimeMillis(), ZoneId.systemDefault())
        snooze.visibility = if (label == null) View.GONE else View.VISIBLE
        if (label != null && snooze.text != label) snooze.text = label
    }

    private fun showOverLockScreen() {
        setShowWhenLocked(true)
        setTurnScreenOn(true)
        @Suppress("DEPRECATION")
        window.addFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
        )
        window.statusBarColor = BACKGROUND
        window.navigationBarColor = BACKGROUND
    }

    // ------------------------------------------------------------------- layout

    private fun buildLayout(): View {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setBackgroundColor(BACKGROUND)
            setPadding(dp(28), dp(72), dp(28), dp(48))
        }

        root.addView(ImageView(this).apply {
            setImageResource(R.drawable.hora_ic_alarm)
            setColorFilter(PURPLE)
        }, LinearLayout.LayoutParams(dp(56), dp(56)))

        clock = text(76f, INK, bold = false).apply { typeface = Typeface.create("sans-serif-light", Typeface.NORMAL) }
        root.addView(clock, wrap(top = 24))

        title = text(26f, INK, bold = true)
        root.addView(title, wrap(top = 8))

        // Os outros despertadores que tocaram junto (ver RingPlanner).
        others = text(20f, PURPLE_GLOW, bold = true)
        root.addView(others, wrap(top = 4))

        subtitle = text(16f, INK_MUTED, bold = false)
        root.addView(subtitle, wrap(top = 8))

        // Empurra os botões para baixo, onde o polegar alcança.
        root.addView(View(this), LinearLayout.LayoutParams(0, 0, 1f))

        snooze = button(fill = Color.TRANSPARENT, stroke = PURPLE, textColor = INK).apply {
            setOnClickListener { AlarmService.snooze(this@AlarmActivity) }
        }
        root.addView(snooze, full(height = 64))

        dismiss = button(fill = MINT, stroke = MINT, textColor = MINT_INK).apply {
            setOnClickListener { AlarmService.dismiss(this@AlarmActivity) }
        }
        root.addView(dismiss, full(height = 72, top = 16))

        return root
    }

    private fun text(sizeSp: Float, color: Int, bold: Boolean) = TextView(this).apply {
        setTextSize(TypedValue.COMPLEX_UNIT_SP, sizeSp)
        setTextColor(color)
        gravity = Gravity.CENTER
        if (bold) setTypeface(typeface, Typeface.BOLD)
    }

    private fun button(fill: Int, stroke: Int, textColor: Int) = TextView(this).apply {
        gravity = Gravity.CENTER
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
        setTextColor(textColor)
        setTypeface(typeface, Typeface.BOLD)
        isClickable = true
        isFocusable = true
        background = GradientDrawable().apply {
            cornerRadius = dp(36).toFloat()
            setColor(fill)
            setStroke(dp(2), stroke)
        }
    }

    private fun wrap(top: Int = 0) = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.WRAP_CONTENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
    ).apply { topMargin = dp(top) }

    private fun full(height: Int, top: Int = 0) = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        dp(height),
    ).apply { topMargin = dp(top) }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private companion object {
        val CLOCK: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")

        // A paleta do app (src/theme.ts), escuro: às 6h, tela clara é agressão.
        val BACKGROUND = Color.parseColor("#0B0716")
        val INK = Color.parseColor("#EDE9F7")
        val INK_MUTED = Color.parseColor("#B9B0D4")
        val PURPLE = Color.parseColor("#7C5CFF")
        val PURPLE_GLOW = Color.parseColor("#A78BFF")
        val MINT = Color.parseColor("#3DDC97")
        val MINT_INK = Color.parseColor("#06281A")
    }
}
