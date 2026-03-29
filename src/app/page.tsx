'use client'

import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import type { Variants } from 'framer-motion'

const containerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.12,
      delayChildren: 0.2,
    },
  },
}

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 24 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.6,
      ease: [0.34, 1.56, 0.64, 1],
    },
  },
}

const cardVariants: Variants = {
  hidden: { opacity: 0, y: 32 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    rotate: i === 0 ? -1.5 : i === 1 ? 0.8 : -0.5,
    transition: {
      duration: 0.7,
      ease: [0.34, 1.56, 0.64, 1],
      delay: 0.5 + i * 0.1,
    },
  }),
}

const PREVIEW_CARDS = [
  { label: 'idea',  title: 'Redesign onboarding flow',  col: 'Idea' },
  { label: 'doing', title: 'Build drag-and-drop board',  col: 'Doing' },
  { label: 'done',  title: 'Set up MySQL schema',        col: 'Done' },
]

const STATUS_COLORS: Record<string, string> = {
  idea:  'bg-dusty-blue text-off-white',
  doing: 'bg-gold-muted text-deep-brown',
  done:  'bg-sage-green text-deep-brown',
}

const FEATURES = [
  'Drag & drop',
  'Rich text notes',
  'Command palette',
  'Instant sync',
  'Zero clutter',
]

export default function LandingPage() {
  const router = useRouter()

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&display=swap');
        @import url('https://fonts.googleapis.com/css2?family=Geist+Mono:wght@300;400;500&display=swap');
      `}</style>

      <main className="min-h-screen w-full bg-void-black text-off-white overflow-x-hidden relative flex flex-col">

        {/* Noise overlay */}
        <div className="pointer-events-none fixed inset-0 bg-noise-subtle opacity-20 z-0" />

        {/* Ambient glow — top left */}
        <div className="pointer-events-none fixed -top-64 -left-64 w-[36rem] h-[36rem] rounded-full bg-gold-accent opacity-[0.04] blur-3xl z-0" />

        {/* Ambient glow — bottom right */}
        <div className="pointer-events-none fixed -bottom-64 -right-64 w-[36rem] h-[36rem] rounded-full bg-dusty-blue opacity-[0.04] blur-3xl z-0" />

        {/* Ambient glow — center subtle */}
        <div className="pointer-events-none fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[60rem] h-[30rem] rounded-full bg-ember-dark opacity-[0.03] blur-3xl z-0" />

        <div className="relative z-10 flex flex-col flex-1 w-full max-w-[1920px] mx-auto px-4 sm:px-8 md:px-14 lg:px-20 xl:px-28 2xl:px-40">

          {/* ── Nav ── */}
          <motion.nav
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="flex items-center justify-between pt-6 sm:pt-8 lg:pt-10 pb-4 border-b border-border-subtle border-opacity-20"
          >
            <span className="font-mono text-sm sm:text-base text-warm-gray tracking-[0.2em] uppercase select-none">
              traxlone
            </span>
            <div className="flex items-center gap-3 sm:gap-5">
              <span className="hidden sm:inline font-mono text-xs text-border-subtle tracking-wider">
                project breakdown board
              </span>
              <span className="font-mono text-xs text-border-subtle border border-border-subtle px-2 py-0.5 rounded-handcrafted-sm">
                v0.1
              </span>
            </div>
          </motion.nav>

          {/* ── Hero Section ── */}
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="visible"
            className="flex flex-col xl:flex-row items-start xl:items-center justify-between gap-10 xl:gap-20 mt-12 sm:mt-16 lg:mt-20 xl:mt-24 2xl:mt-32 flex-1"
          >

            {/* Left — Copy */}
            <div className="flex flex-col gap-5 sm:gap-6 lg:gap-7 w-full xl:max-w-2xl 2xl:max-w-3xl">

              {/* Badge */}
              <motion.div variants={itemVariants}>
                <span className="inline-block font-mono text-xs sm:text-sm text-gold-muted tracking-widest uppercase border border-gold-muted border-opacity-40 px-3 py-1.5 rounded-handcrafted-sm">
                  Personal Kanban · Three Columns · No Noise
                </span>
              </motion.div>

              {/* Headline */}
              <motion.h1
                variants={itemVariants}
                className="font-display text-4xl sm:text-5xl md:text-6xl lg:text-7xl xl:text-7xl 2xl:text-8xl text-off-white leading-[1.05] tracking-tight"
              >
                Break it down.{' '}
                <br className="hidden sm:block" />
                <span className="italic text-gold-accent">
                  Get it done.
                </span>
              </motion.h1>

              {/* Sub */}
              <motion.p
                variants={itemVariants}
                className="font-mono text-xs sm:text-sm lg:text-base text-warm-gray leading-relaxed max-w-lg 2xl:max-w-xl"
              >
                A personal kanban board built for clarity. Three columns —{' '}
                <span className="text-off-white">Idea</span>,{' '}
                <span className="text-gold-accent">Doing</span>,{' '}
                <span className="text-sage-green">Done</span>.
                No sprints. No velocity charts. No noise.
                Just your work, laid out like cards on a desk.
              </motion.p>

              {/* CTA */}
              <motion.div
                variants={itemVariants}
                className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-5 pt-1"
              >
                <button
                  onClick={() => router.push('/dashboard')}
                  className="w-full sm:w-auto bg-gold-accent text-deep-brown font-mono text-sm sm:text-base px-7 py-3 sm:py-3.5 rounded-handcrafted-sm shadow-paper-2 hover:shadow-paper-3 hover:-translate-y-px transition-all duration-200 ease-spring font-medium tracking-wide"
                >
                  Open Board →
                </button>
                <span className="font-mono text-xs text-border-subtle flex items-center gap-2">
                  or press{' '}
                  <kbd className="border border-border-subtle text-warm-gray px-2 py-0.5 rounded-handcrafted-sm font-mono">
                    Ctrl
                  </kbd>
                  <kbd className="border border-border-subtle text-warm-gray px-2 py-0.5 rounded-handcrafted-sm font-mono">
                    K
                  </kbd>
                  <span className="text-border-subtle">anywhere</span>
                </span>
              </motion.div>

              {/* Feature pills */}
              <motion.div
                variants={itemVariants}
                className="flex flex-wrap gap-2 pt-1"
              >
                {FEATURES.map((f) => (
                  <span
                    key={f}
                    className="font-mono text-xs text-warm-gray border border-border-subtle px-3 py-1 rounded-handcrafted-sm hover:border-gold-muted hover:text-gold-muted transition-colors duration-200"
                  >
                    {f}
                  </span>
                ))}
              </motion.div>
            </div>

            {/* Right — Preview Cards */}
            <div className="w-full xl:flex-shrink-0 xl:w-[420px] 2xl:w-[520px]">
              {/* Card stack wrapper — fixed aspect on mobile, free on desktop */}
              <div className="relative w-full max-w-sm sm:max-w-md xl:max-w-none mx-auto xl:mx-0 h-[260px] sm:h-[300px] xl:h-[340px] 2xl:h-[380px]">
                {PREVIEW_CARDS.map((card, i) => (
                  <motion.div
                    key={card.title}
                    custom={i}
                    variants={cardVariants}
                    initial="hidden"
                    animate="visible"
                    className={[
                      'absolute bg-card border border-border-subtle shadow-paper-2',
                      'rounded-handcrafted-md px-4 sm:px-5 py-4 sm:py-5',
                      'w-[72%] sm:w-[68%] xl:w-72 2xl:w-80',
                      i === 0
                        ? 'top-0 left-0'
                        : i === 1
                        ? 'top-[13%] left-[14%]'
                        : 'top-[26%] left-[28%]',
                    ].join(' ')}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <span
                        className={`font-mono text-xs px-2 py-0.5 rounded-handcrafted-sm ${STATUS_COLORS[card.label]}`}
                      >
                        {card.col}
                      </span>
                      {card.label === 'doing' && (
                        <span className="w-1.5 h-1.5 rounded-full bg-gold-accent animate-pulse" />
                      )}
                    </div>
                    <p className="font-display text-sm sm:text-base 2xl:text-lg text-off-white leading-snug">
                      {card.title}
                    </p>
                    <div className="mt-3 h-px w-full bg-border-subtle opacity-40" />
                    <p className="mt-2 font-mono text-xs text-warm-gray opacity-50">
                      just now
                    </p>
                  </motion.div>
                ))}
              </div>
            </div>
          </motion.div>

          {/* ── Divider + Stats Row ── */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1.0, duration: 0.6 }}
            className="grid grid-cols-3 gap-4 sm:gap-8 lg:gap-12 mt-12 sm:mt-16 lg:mt-20 2xl:mt-24 pt-8 sm:pt-10 border-t border-border-subtle border-opacity-20"
          >
            {[
              { value: '3',        label: 'columns. that\'s it.' },
              { value: 'Ctrl+K',   label: 'command palette' },
              { value: '∞',        label: 'projects & tasks' },
            ].map(({ value, label }) => (
              <div key={label} className="flex flex-col gap-1 sm:gap-2">
                <span className="font-display text-2xl sm:text-3xl lg:text-4xl 2xl:text-5xl text-gold-accent">
                  {value}
                </span>
                <span className="font-mono text-xs sm:text-sm text-warm-gray opacity-70 leading-snug">
                  {label}
                </span>
              </div>
            ))}
          </motion.div>

          {/* ── Footer ── */}
          <motion.footer
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1.3, duration: 0.5 }}
            className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 sm:gap-0 py-6 sm:py-8 mt-8 sm:mt-10 lg:mt-12 border-t border-border-subtle border-opacity-20"
          >
            <span className="font-mono text-xs text-border-subtle">
              built for focus, not management
            </span>
            <span className="font-mono text-xs text-border-subtle">
              idea → doing → done
            </span>
          </motion.footer>

        </div>
      </main>
    </>
  )
}