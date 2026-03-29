'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import type { Variants } from 'framer-motion'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
} from '@dnd-kit/core'
import type { DragEndEvent, DragStartEvent, UniqueIdentifier } from '@dnd-kit/core'
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useEditor, EditorContent } from '@tiptap/react'
import type { Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import * as Dialog from '@radix-ui/react-dialog'
import * as Tooltip from '@radix-ui/react-tooltip'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import toast from 'react-hot-toast'
import { formatDistanceToNow, isPast, isToday, differenceInDays, format } from 'date-fns'
import { Command } from 'cmdk'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'

import type { Project, Task, ApiResponse } from '@/app/api/crud/route'

// ── Types ──────────────────────────────────────────────────────────────────

type Status = 'idea' | 'doing' | 'done'
type View   = 'board' | 'calendar'

// ── Constants ──────────────────────────────────────────────────────────────

const COLUMNS: { id: Status; label: string }[] = [
  { id: 'idea',  label: 'Idea'  },
  { id: 'doing', label: 'Doing' },
  { id: 'done',  label: 'Done'  },
]

const COLUMN_ACCENT: Record<Status, string> = {
  idea:  'text-dusty-blue',
  doing: 'text-gold-accent',
  done:  'text-sage-green',
}

const COLUMN_DOT: Record<Status, string> = {
  idea:  'bg-dusty-blue',
  doing: 'bg-gold-accent',
  done:  'bg-sage-green',
}

const STATUS_BG: Record<Status, string> = {
  idea:  'bg-dusty-blue text-off-white',
  doing: 'bg-gold-muted text-deep-brown',
  done:  'bg-sage-green text-deep-brown',
}

const STATUS_CAL_COLOR: Record<Status, string> = {
  idea:  '#6b8fa3',
  doing: '#c9a84c',
  done:  '#7a9e7e',
}

// ── Variants ───────────────────────────────────────────────────────────────

const fadeUp: Variants = {
  hidden:  { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0,  transition: { duration: 0.3,  ease: [0.34, 1.56, 0.64, 1] } },
  exit:    { opacity: 0, y: -8, transition: { duration: 0.18 } },
}

const panelVariants: Variants = {
  hidden:  { x: '100%', opacity: 0 },
  visible: { x: 0,      opacity: 1, transition: { duration: 0.3, ease: [0.34, 1.56, 0.64, 1] } },
  exit:    { x: '100%', opacity: 0, transition: { duration: 0.2, ease: 'easeIn' } },
}

const scaleIn: Variants = {
  hidden:  { opacity: 0, scale: 0.95 },
  visible: { opacity: 1, scale: 1,    transition: { duration: 0.15 } },
  exit:    { opacity: 0, scale: 0.95, transition: { duration: 0.1  } },
}

// ── API helper ─────────────────────────────────────────────────────────────

async function apiFetch<T>(
  method: string,
  body?: Record<string, unknown>,
  params?: string,
): Promise<ApiResponse<T>> {
  try {
    const res = await fetch(`/api/crud${params ? `?${params}` : ''}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    return (await res.json()) as ApiResponse<T>
  } catch {
    return { success: false, error: 'Network error' }
  }
}

function safeFromNow(d: string): string {
  try {
    const date = new Date(d)
    return isNaN(date.getTime()) ? '—' : formatDistanceToNow(date, { addSuffix: true })
  } catch { return '—' }
}

function deadlineLabel(deadline: string): { text: string; cls: string } {
  try {
    const d = new Date(deadline)
    if (isNaN(d.getTime())) return { text: '', cls: '' }
    if (isPast(d) && !isToday(d)) return { text: 'Overdue',   cls: 'text-terra-cotta' }
    if (isToday(d))               return { text: 'Due today', cls: 'text-gold-accent'  }
    const diff = differenceInDays(d, new Date())
    if (diff <= 3) return { text: `${diff}d left`,     cls: 'text-gold-muted'    }
    return             { text: format(d, 'MMM d'),     cls: 'text-border-subtle' }
  } catch { return { text: '', cls: '' } }
}

// ── Browser notification ───────────────────────────────────────────────────

async function requestNotificationPermission(): Promise<boolean> {
  if (!('Notification' in window)) return false
  if (Notification.permission === 'granted') return true
  if (Notification.permission === 'denied')  return false
  const result = await Notification.requestPermission()
  return result === 'granted'
}

function sendBrowserNotification(title: string, body: string) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return
  new Notification(title, { body, icon: '/favicon.ico' })
}

function checkDeadlineNotifications(tasks: Task[]) {
  tasks.forEach((task) => {
    if (!task.deadline || task.status === 'done') return
    try {
      const d = new Date(task.deadline)
      if (isNaN(d.getTime())) return
      if (isToday(d))        sendBrowserNotification('⏰ Due Today — Traxlone',  `"${task.title}" is due today!`)
      else if (isPast(d))    sendBrowserNotification('🔴 Overdue — Traxlone',    `"${task.title}" is past its deadline.`)
    } catch { /* ignore */ }
  })
}

// ── Droppable column ───────────────────────────────────────────────────────

function DroppableColumn({ status, children }: { status: Status; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `droppable-${status}` })
  return (
    <div
      ref={setNodeRef}
      className={[
        'flex-1 overflow-y-auto px-3 pb-3 min-h-[120px] transition-colors duration-150 rounded-sm',
        isOver ? 'bg-white bg-opacity-[0.03]' : '',
      ].join(' ')}
    >
      {children}
    </div>
  )
}

// ── TiptapEditor — immediatelyRender:false fixes SSR hydration error ────────

function TiptapEditor({ content, onUpdate }: { content: string; onUpdate: (h: string) => void }) {
  const editor: Editor | null = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit,
      Placeholder.configure({ placeholder: 'Add notes, context, anything…' }),
    ],
    content,
    onUpdate: ({ editor }) => onUpdate(editor.getHTML()),
    editorProps: {
      attributes: {
        class: 'prose prose-invert prose-sm max-w-none focus:outline-none font-mono text-xs text-warm-gray leading-relaxed min-h-[80px] p-1',
      },
    },
  })
  return <EditorContent editor={editor} />
}

// ── QuickAddModal — preview sebelum add ────────────────────────────────────

function QuickAddModal({
  open,
  status,
  projectId,
  onClose,
  onAdd,
}: {
  open:      boolean
  status:    Status
  projectId: number
  onClose:   () => void
  onAdd:     (t: Task) => void
}) {
  const [title,    setTitle]    = useState('')
  const [deadline, setDeadline] = useState('')
  const [saving,   setSaving]   = useState(false)

  // reset saat dibuka
  useEffect(() => {
    if (open) { setTitle(''); setDeadline('') }
  }, [open])

  const submit = useCallback(async () => {
    const trimmed = title.trim()
    if (!trimmed) { toast.error('Title is required'); return }
    setSaving(true)
    const res = await apiFetch<Task>('POST', {
      action:     'create_task',
      project_id: projectId,
      title:      trimmed,
      status,
      deadline:   deadline || null,
    })
    if (res.success && res.data) {
      onAdd(res.data)
      toast.success('Task added')
      onClose()
    } else {
      toast.error(res.error ?? 'Failed to add task')
    }
    setSaving(false)
  }, [title, deadline, projectId, status, onAdd, onClose])

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit() }
    if (e.key === 'Escape') onClose()
  }

  const dl = deadline ? deadlineLabel(deadline) : null

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 bg-modal-backdrop backdrop-blur-sm z-50 flex items-center justify-center px-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0,  scale: 1 }}
            exit={{   opacity: 0, y: 8,   scale: 0.97 }}
            transition={{ duration: 0.2, ease: [0.34, 1.56, 0.64, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-surface border border-border-subtle rounded-handcrafted-lg shadow-paper-3 overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-border-subtle border-opacity-20">
              <div className="flex items-center gap-2">
                <span className={`w-1.5 h-1.5 rounded-full ${COLUMN_DOT[status]}`} />
                <span className={`font-mono text-xs uppercase tracking-widest ${COLUMN_ACCENT[status]}`}>
                  New task — {status}
                </span>
              </div>
              <button onClick={onClose} className="text-border-subtle hover:text-off-white transition-colors p-1">
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                  <line x1="2" y1="2" x2="12" y2="12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                  <line x1="12" y1="2" x2="2" y2="12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                </svg>
              </button>
            </div>

            {/* Body */}
            <div className="px-5 py-5 flex flex-col gap-5">

              {/* Title */}
              <div className="flex flex-col gap-1.5">
                <label className="font-mono text-xs text-border-subtle">Title <span className="text-terra-cotta">*</span></label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onKeyDown={handleKey}
                  placeholder="What needs to be done?"
                  autoFocus
                  className="bg-transparent border-b border-border-subtle text-off-white font-display text-base px-0 py-1.5 outline-none focus:border-gold-accent transition-colors rounded-none placeholder:text-border-subtle"
                />
              </div>

              {/* Deadline */}
              <div className="flex flex-col gap-1.5">
                <label className="font-mono text-xs text-border-subtle">Deadline <span className="text-border-subtle opacity-50">(optional)</span></label>
                <input
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="bg-transparent border-b border-border-subtle text-off-white font-mono text-sm px-0 py-1.5 outline-none focus:border-gold-accent transition-colors rounded-none [color-scheme:dark] w-full"
                />
                {dl && dl.text && (
                  <span className={`font-mono text-xs ${dl.cls}`}>{dl.text}</span>
                )}
              </div>

              {/* Preview card */}
              {title.trim() && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                  className="bg-card border border-border-subtle rounded-handcrafted-md px-4 py-3 rotate-tilt-1"
                >
                  <p className="font-mono text-xs text-border-subtle mb-1.5 uppercase tracking-wider">Preview</p>
                  <p className="font-display text-sm text-off-white leading-snug">{title.trim()}</p>
                  {dl && dl.text && (
                    <div className={`flex items-center gap-1 mt-1.5 ${dl.cls}`}>
                      <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                        <circle cx="5" cy="5" r="4" stroke="currentColor" strokeWidth="1.1"/>
                        <line x1="5" y1="2.5" x2="5" y2="5" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round"/>
                        <line x1="5" y1="5" x2="7" y2="6.5" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round"/>
                      </svg>
                      <span className="font-mono text-xs">{dl.text}</span>
                    </div>
                  )}
                </motion.div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 pb-5 flex gap-3 justify-end">
              <button
                onClick={onClose}
                className="font-mono text-xs text-warm-gray px-4 py-2 rounded-handcrafted-sm hover:text-off-white transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={submit}
                disabled={saving || !title.trim()}
                className="font-mono text-xs bg-gold-accent text-deep-brown px-5 py-2 rounded-handcrafted-sm shadow-paper-1 hover:shadow-paper-2 hover:-translate-y-px transition-all duration-200 ease-spring disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {saving ? 'Adding…' : 'Add task'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

// ── QuickAdd — tombol + di kolom, buka QuickAddModal ──────────────────────

function QuickAdd({ status, projectId, onAdd }: { status: Status; projectId: number; onAdd: (t: Task) => void }) {
  const [modalOpen, setModalOpen] = useState(false)

  return (
    <>
      <button
        onClick={() => setModalOpen(true)}
        className="w-full text-left font-mono text-xs text-border-subtle hover:text-warm-gray px-1 py-2 transition-colors flex items-center gap-2 select-none"
      >
        <span className="text-base leading-none">+</span>
        <span>Add task</span>
      </button>

      <QuickAddModal
        open={modalOpen}
        status={status}
        projectId={projectId}
        onClose={() => setModalOpen(false)}
        onAdd={onAdd}
      />
    </>
  )
}

// ── SortableTaskCard ───────────────────────────────────────────────────────

function SortableTaskCard({
  task, isNextAction, onSelect, onDelete,
}: {
  task: Task; isNextAction: boolean
  onSelect: (t: Task) => void; onDelete: (id: number) => void
}) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id })
  const tilt = task.id % 3 === 0 ? 'rotate-tilt-1' : task.id % 3 === 1 ? 'rotate-tilt-2' : 'rotate-tilt-3'
  const dl   = task.deadline ? deadlineLabel(task.deadline) : null

  return (
    <motion.div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      variants={fadeUp} initial="hidden" animate="visible" exit="exit" layout
      className={[
        'relative bg-card rounded-handcrafted-md px-4 py-3.5',
        'border border-border-subtle shadow-paper-1',
        'transition-all duration-200 ease-spring hover:-translate-y-px hover:shadow-paper-2',
        tilt,
        isDragging   ? 'opacity-20 scale-95 cursor-grabbing' : 'cursor-grab',
        isNextAction ? 'border-l-2 border-l-gold-accent shadow-paper-2' : '',
      ].join(' ')}
      {...attributes} {...listeners}
    >
      <AnimatePresence mode="wait">
        {confirmDelete ? (
          <motion.div key="del" variants={scaleIn} initial="hidden" animate="visible" exit="exit"
            className="absolute inset-0 bg-mahogany rounded-handcrafted-md flex items-center justify-between px-4 z-10"
          >
            <span className="font-mono text-xs text-off-white">Delete?</span>
            <div className="flex gap-2">
              <button onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onDelete(task.id) }}
                className="font-mono text-xs text-off-white border border-off-white border-opacity-50 px-2.5 py-1 rounded-handcrafted-sm hover:bg-off-white hover:text-mahogany transition-colors">Yes</button>
              <button onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); setConfirmDelete(false) }}
                className="font-mono text-xs text-warm-gray px-2 py-1 rounded-handcrafted-sm hover:text-off-white transition-colors">No</button>
            </div>
          </motion.div>
        ) : (
          <motion.div key="content" variants={scaleIn} initial="hidden" animate="visible" exit="exit">
            <div className="flex items-start justify-between gap-2">
              <p className="font-display text-sm text-off-white leading-snug flex-1 cursor-pointer hover:text-gold-accent transition-colors"
                onPointerDown={(e) => e.stopPropagation()} onClick={() => onSelect(task)}
              >{task.title}</p>
              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button onPointerDown={(e) => e.stopPropagation()}
                    className="text-border-subtle hover:text-warm-gray transition-colors mt-0.5 flex-shrink-0 p-0.5">
                    <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
                      <circle cx="6.5" cy="2"   r="1.1" fill="currentColor"/>
                      <circle cx="6.5" cy="6.5" r="1.1" fill="currentColor"/>
                      <circle cx="6.5" cy="11"  r="1.1" fill="currentColor"/>
                    </svg>
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content onPointerDown={(e) => e.stopPropagation()}
                    className="bg-surface border border-border-subtle rounded-handcrafted-md shadow-paper-3 py-1 min-w-[140px] z-50" sideOffset={4}>
                    <DropdownMenu.Item onSelect={() => onSelect(task)}
                      className="font-mono text-xs text-warm-gray px-3 py-2 cursor-pointer hover:bg-hover-state hover:text-off-white outline-none transition-colors">Open detail</DropdownMenu.Item>
                    <DropdownMenu.Separator className="h-px bg-border-subtle my-1 opacity-30" />
                    <DropdownMenu.Item onSelect={() => setConfirmDelete(true)}
                      className="font-mono text-xs text-terra-cotta px-3 py-2 cursor-pointer hover:bg-hover-state outline-none transition-colors">Delete task</DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            </div>

            {dl && dl.text && (
              <div className={`flex items-center gap-1 mt-1.5 ${dl.cls}`}>
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <circle cx="5" cy="5" r="4" stroke="currentColor" strokeWidth="1.1"/>
                  <line x1="5" y1="2.5" x2="5" y2="5" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round"/>
                  <line x1="5" y1="5" x2="7" y2="6.5" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round"/>
                </svg>
                <span className="font-mono text-xs">{dl.text}</span>
              </div>
            )}

            <p className="font-mono text-xs text-border-subtle mt-1.5 opacity-50 select-none">
              {safeFromNow(task.updated_at)}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}

// ── EmptyState ─────────────────────────────────────────────────────────────

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-10 gap-3">
      <svg width="34" height="34" viewBox="0 0 34 34" fill="none" className="stroke-warm-gray opacity-25">
        <rect x="3" y="7" width="28" height="20" rx="3" strokeWidth="1.2"/>
        <line x1="9" y1="13" x2="25" y2="13" strokeWidth="1.2" strokeLinecap="round"/>
        <line x1="9" y1="18" x2="19" y2="18" strokeWidth="1.2" strokeLinecap="round"/>
      </svg>
      <span className="font-mono text-xs text-warm-gray opacity-25 select-none">no tasks yet</span>
    </div>
  )
}

// ── DetailPanel ────────────────────────────────────────────────────────────

function DetailPanel({ task, onClose, onUpdate }: {
  task: Task; onClose: () => void; onUpdate: (t: Task) => void
}) {
  const [title,    setTitle]    = useState(task.title)
  const [status,   setStatus]   = useState<Status>(task.status)
  const [deadline, setDeadline] = useState(task.deadline ?? '')
  const [notes,    setNotes]    = useState('')
  const [saving,   setSaving]   = useState(false)

  const save = useCallback(async () => {
    const trimmed = title.trim()
    if (!trimmed) { toast.error('Title cannot be empty'); return }
    setSaving(true)
    const res = await apiFetch<Task>('PUT', {
      action: 'update_task', id: task.id,
      title: trimmed, status, position: task.position,
      deadline: deadline || null,
    })
    if (res.success && res.data) {
      onUpdate(res.data)
      toast.success('Saved')
      if (deadline) {
        const d = new Date(deadline)
        if (!isNaN(d.getTime()) && isToday(d))
          sendBrowserNotification('⏰ Reminder — Traxlone', `"${trimmed}" is due today!`)
      }
    } else toast.error(res.error ?? 'Failed')
    setSaving(false)
  }, [title, status, deadline, task.id, task.position, onUpdate])

  const dl = deadline ? deadlineLabel(deadline) : null

  return (
    <motion.div variants={panelVariants} initial="hidden" animate="visible" exit="exit"
      className="fixed right-0 top-0 h-full w-full sm:w-96 lg:w-[420px] bg-surface border-l border-border-subtle border-opacity-40 shadow-paper-3 z-40 flex flex-col"
    >
      <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-border-subtle border-opacity-20 flex-shrink-0">
        <span className="font-mono text-xs text-border-subtle uppercase tracking-widest">Task Detail</span>
        <button onClick={onClose} className="text-border-subtle hover:text-off-white transition-colors p-1">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <line x1="3" y1="3" x2="13" y2="13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
            <line x1="13" y1="3" x2="3" y2="13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
          </svg>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-5 flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <label className="font-mono text-xs text-border-subtle">Title</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)}
            className="bg-transparent border-b border-border-subtle text-off-white font-display text-lg px-0 py-1.5 outline-none focus:border-gold-accent transition-colors rounded-none"/>
        </div>

        <div className="flex flex-col gap-2">
          <label className="font-mono text-xs text-border-subtle">Status</label>
          <div className="flex gap-2 flex-wrap">
            {(['idea', 'doing', 'done'] as Status[]).map((s) => (
              <button key={s} onClick={() => setStatus(s)}
                className={['font-mono text-xs px-3 py-1.5 rounded-handcrafted-sm border transition-all duration-200 capitalize',
                  status === s ? STATUS_BG[s] : 'border-border-subtle text-warm-gray hover:border-warm-gray'].join(' ')}>
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="font-mono text-xs text-border-subtle">Deadline</label>
          <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)}
            className="bg-transparent border-b border-border-subtle text-off-white font-mono text-sm px-0 py-1.5 outline-none focus:border-gold-accent transition-colors rounded-none [color-scheme:dark] w-full"/>
          {dl && dl.text && (
            <div className="flex items-center justify-between">
              <span className={`font-mono text-xs ${dl.cls}`}>{dl.text}</span>
              <button onClick={() => setDeadline('')} className="font-mono text-xs text-border-subtle hover:text-terra-cotta transition-colors">clear</button>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <label className="font-mono text-xs text-border-subtle">Notes</label>
          <div className="border border-border-subtle rounded-handcrafted-md px-3 py-2.5 focus-within:border-gold-accent transition-colors">
            <TiptapEditor content={notes} onUpdate={setNotes} />
          </div>
        </div>

        <div className="flex flex-col gap-1 pt-2 border-t border-border-subtle border-opacity-20">
          <span className="font-mono text-xs text-border-subtle opacity-60">Created {safeFromNow(task.created_at)}</span>
          <span className="font-mono text-xs text-border-subtle opacity-60">Updated {safeFromNow(task.updated_at)}</span>
        </div>
      </div>

      <div className="px-5 py-4 border-t border-border-subtle border-opacity-20 flex-shrink-0">
        <button onClick={save} disabled={saving}
          className="w-full bg-gold-accent text-deep-brown font-mono text-sm py-2.5 rounded-handcrafted-sm shadow-paper-1 hover:shadow-paper-2 hover:-translate-y-px transition-all duration-200 ease-spring disabled:opacity-50 disabled:cursor-not-allowed">
          {saving ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </motion.div>
  )
}

// ── CalendarView ───────────────────────────────────────────────────────────

function CalendarView({ tasks, onSelect }: { tasks: Task[]; onSelect: (t: Task) => void }) {
  const events = tasks
    .filter((t) => !!t.deadline)
    .map((t) => ({
      id: String(t.id), title: t.title, date: t.deadline as string,
      color: STATUS_CAL_COLOR[t.status], extendedProps: { task: t },
    }))

  return (
    <div className="flex-1 overflow-auto px-4 sm:px-6 py-4">
      <style>{`
        .fc { font-family: 'Geist Mono', monospace; font-size: 12px; }
        .fc .fc-toolbar-title { font-size: 14px; font-weight: 500; color: #f5f0e8; }
        .fc .fc-button { background: transparent !important; border: 1px solid rgba(255,255,255,0.12) !important; color: #9a9488 !important; font-size: 11px !important; border-radius: 4px !important; padding: 3px 8px !important; }
        .fc .fc-button:hover { border-color: rgba(255,255,255,0.3) !important; color: #f5f0e8 !important; }
        .fc .fc-col-header-cell-cushion { color: #6b6560; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; }
        .fc .fc-daygrid-day-number { color: #6b6560; font-size: 11px; }
        .fc .fc-day-today .fc-daygrid-day-number { color: #c9a84c; }
        .fc .fc-day-today { background: rgba(201,168,76,0.05) !important; }
        .fc td, .fc th { border-color: rgba(255,255,255,0.06) !important; }
        .fc .fc-scrollgrid { border-color: rgba(255,255,255,0.06) !important; }
        .fc .fc-daygrid-event { border-radius: 4px !important; border: none !important; padding: 1px 4px !important; font-size: 11px !important; cursor: pointer; }
        .fc-theme-standard td, .fc-theme-standard th { border-color: rgba(255,255,255,0.06); }
      `}</style>
      <FullCalendar
        plugins={[dayGridPlugin]}
        initialView="dayGridMonth"
        events={events}
        height="100%"
        eventClick={({ event }) => onSelect(event.extendedProps.task as Task)}
        headerToolbar={{ left: 'prev,next today', center: 'title', right: '' }}
      />
    </div>
  )
}

// ── CommandPalette ─────────────────────────────────────────────────────────

function CommandPalette({ open, onClose, projects, tasks, onSelectProject }: {
  open: boolean; onClose: () => void
  projects: Project[]; tasks: Task[]
  onSelectProject: (p: Project) => void
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
          className="fixed inset-0 bg-modal-backdrop backdrop-blur-sm z-50 flex items-start justify-center pt-[15vh]"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }} transition={{ duration: 0.2, ease: [0.34, 1.56, 0.64, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg mx-4 bg-surface border border-border-subtle rounded-handcrafted-lg shadow-paper-3 overflow-hidden"
          >
            <Command>
              <Command.Input placeholder="Search projects, tasks…"
                className="w-full bg-transparent px-4 py-3.5 font-mono text-sm text-off-white border-b border-border-subtle border-opacity-40 outline-none placeholder:text-border-subtle"/>
              <Command.List className="max-h-72 overflow-y-auto py-2">
                <Command.Empty className="font-mono text-xs text-border-subtle px-4 py-6 text-center">No results.</Command.Empty>
                {projects.length > 0 && (
                  <Command.Group>
                    <p className="font-mono text-xs text-border-subtle px-4 py-1.5 uppercase tracking-wider">Projects</p>
                    {projects.map((p) => (
                      <Command.Item key={p.id} value={p.name} onSelect={() => { onSelectProject(p); onClose() }}
                        className="font-mono text-sm text-warm-gray px-4 py-2 cursor-pointer hover:bg-hover-state hover:text-off-white outline-none transition-colors">
                        {p.name}
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}
                {tasks.length > 0 && (
                  <Command.Group>
                    <p className="font-mono text-xs text-border-subtle px-4 py-1.5 uppercase tracking-wider mt-1">Tasks</p>
                    {tasks.map((t) => (
                      <Command.Item key={t.id} value={t.title}
                        className="font-mono text-sm text-warm-gray px-4 py-2 cursor-pointer hover:bg-hover-state hover:text-off-white outline-none transition-colors flex items-center justify-between">
                        <span>{t.title}</span>
                        <span className="text-xs text-border-subtle capitalize">{t.status}</span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}
              </Command.List>
            </Command>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

// ── Dashboard ──────────────────────────────────────────────────────────────

export default function Dashboard() {
  const router = useRouter()

  const [projects,      setProjects]      = useState<Project[]>([])
  const [activeProject, setActiveProject] = useState<Project | null>(null)
  const [tasks,         setTasks]         = useState<Task[]>([])
  const [selectedTask,  setSelectedTask]  = useState<Task | null>(null)
  const [activeDragId,  setActiveDragId]  = useState<UniqueIdentifier | null>(null)
  const [cmdOpen,       setCmdOpen]       = useState(false)
  const [dialogOpen,    setDialogOpen]    = useState(false)
  const [sidebarOpen,   setSidebarOpen]   = useState(true)
  const [loading,       setLoading]       = useState(true)
  const [newName,       setNewName]       = useState('')
  const [newDesc,       setNewDesc]       = useState('')
  const [currentView,   setCurrentView]   = useState<View>('board')
  const [notifGranted,  setNotifGranted]  = useState(false)

  const tasksRef = useRef<Task[]>([])
  useEffect(() => { tasksRef.current = tasks }, [tasks])

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }))

  useEffect(() => {
    requestNotificationPermission().then(setNotifGranted)
  }, [])

  useEffect(() => {
    if (notifGranted && tasks.length > 0) checkDeadlineNotifications(tasks)
  }, [tasks, notifGranted])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); setCmdOpen((v) => !v) }
      if (e.key === 'Escape') setCmdOpen(false)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  useEffect(() => {
    ;(async () => {
      setLoading(true)
      const res = await apiFetch<Project[]>('GET', undefined, 'type=projects')
      if (res.success && res.data?.length) { setProjects(res.data); setActiveProject(res.data[0]) }
      else { setProjects([]); setActiveProject(null) }
      setLoading(false)
    })()
  }, [])

  useEffect(() => {
    if (!activeProject) { setTasks([]); return }
    ;(async () => {
      const res = await apiFetch<Task[]>('GET', undefined, `type=tasks&project_id=${activeProject.id}`)
      setTasks(res.success && res.data ? res.data : [])
    })()
  }, [activeProject])

  const tasksByStatus = useCallback(
    (s: Status) => tasks.filter((t) => t.status === s).sort((a, b) => a.position - b.position),
    [tasks]
  )

  const getStatusFromId = useCallback((id: UniqueIdentifier): Status | null => {
    if (typeof id === 'string' && id.startsWith('droppable-')) return id.replace('droppable-', '') as Status
    return tasksRef.current.find((t) => t.id === id)?.status ?? null
  }, [])

  const handleDragStart = useCallback(({ active }: DragStartEvent) => setActiveDragId(active.id), [])

  const handleDragEnd = useCallback(async ({ active, over }: DragEndEvent) => {
    setActiveDragId(null)
    if (!over) return
    const current    = tasksRef.current
    const activeTask = current.find((t) => t.id === active.id)
    if (!activeTask) return
    const targetStatus = getStatusFromId(over.id)
    if (!targetStatus) return

    if (activeTask.status === targetStatus) {
      const col    = current.filter((t) => t.status === targetStatus).sort((a, b) => a.position - b.position)
      const oldIdx = col.findIndex((t) => t.id === active.id)
      const newIdx = col.findIndex((t) => t.id === over.id)
      if (oldIdx === -1 || newIdx === -1 || oldIdx === newIdx) return
      const updated = arrayMove(col, oldIdx, newIdx).map((t, i) => ({ ...t, position: i }))
      setTasks((prev) => [...prev.filter((t) => t.status !== targetStatus), ...updated])
      await apiFetch<null>('PUT', { action: 'reorder_tasks', tasks: updated.map(({ id, position }) => ({ id, position })) })
    } else {
      const newPosition = current.filter((t) => t.status === targetStatus).length
      setTasks((prev) => prev.map((t) => t.id === activeTask.id ? { ...t, status: targetStatus, position: newPosition } : t))
      const res = await apiFetch<Task>('PUT', {
        action: 'update_task', id: activeTask.id,
        title: activeTask.title, status: targetStatus, position: newPosition,
        deadline: activeTask.deadline ?? null,
      })
      if (!res.success) {
        setTasks((prev) => prev.map((t) => t.id === activeTask.id ? { ...t, status: activeTask.status, position: activeTask.position } : t))
        toast.error('Failed to move task')
      }
    }
  }, [getStatusFromId])

  const createProject = useCallback(async () => {
    const name = newName.trim()
    if (!name) { toast.error('Name is required'); return }
    const res = await apiFetch<Project>('POST', { action: 'create_project', name, description: newDesc.trim() })
    if (res.success && res.data) {
      const p = res.data as Project
      setProjects((prev) => [p, ...prev]); setActiveProject(p); setTasks([])
      setDialogOpen(false); setNewName(''); setNewDesc('')
      toast.success('Project created')
    } else toast.error(res.error ?? 'Failed')
  }, [newName, newDesc])

  const deleteProject = useCallback(async (id: number) => {
    const res = await apiFetch<null>('DELETE', { action: 'delete_project', id })
    if (res.success) {
      const next = projects.filter((p) => p.id !== id)
      setProjects(next); setActiveProject(next[0] ?? null); setTasks([])
      toast.success('Project deleted')
    } else toast.error(res.error ?? 'Failed')
  }, [projects])

  const handleAddTask    = useCallback((t: Task) => setTasks((prev) => [...prev, t]), [])
  const handleDeleteTask = useCallback(async (id: number) => {
    setTasks((prev) => prev.filter((t) => t.id !== id))
    if (selectedTask?.id === id) setSelectedTask(null)
    const res = await apiFetch<null>('DELETE', { action: 'delete_task', id })
    if (!res.success) toast.error(res.error ?? 'Failed')
    else toast.success('Task deleted')
  }, [selectedTask])

  const handleUpdateTask = useCallback((updated: Task) => {
    setTasks((prev) => prev.map((t) => t.id === updated.id ? updated : t))
    setSelectedTask(updated)
  }, [])

  const activeDragTask = activeDragId ? tasks.find((t) => t.id === activeDragId) ?? null : null

  if (loading) return (
    <div className="min-h-screen bg-void-black flex items-center justify-center">
      <span className="font-mono text-xs text-border-subtle animate-pulse tracking-widest">loading traxlone…</span>
    </div>
  )

  return (
    <Tooltip.Provider delayDuration={400}>
      <div className="min-h-screen w-full bg-void-black text-off-white flex overflow-hidden">
        <div className="pointer-events-none fixed inset-0 bg-noise-subtle opacity-20 z-0" />

        {/* Sidebar */}
        <AnimatePresence initial={false}>
          {sidebarOpen && (
            <motion.aside key="sidebar"
              initial={{ width: 0, opacity: 0 }} animate={{ width: 224, opacity: 1 }} exit={{ width: 0, opacity: 0 }}
              transition={{ duration: 0.26, ease: [0.34, 1.56, 0.64, 1] }}
              className="relative z-20 flex-shrink-0 bg-surface border-r border-border-subtle border-opacity-30 flex flex-col h-screen overflow-hidden"
            >
              <div className="w-56 flex flex-col h-full">
                <div className="flex items-center justify-between px-4 pt-5 pb-4 border-b border-border-subtle border-opacity-20 flex-shrink-0">
                  <Tooltip.Root>
                    <Tooltip.Trigger asChild>
                      <button onClick={() => router.push('/')}
                        className="font-mono text-sm text-warm-gray tracking-widest uppercase hover:text-off-white transition-colors flex items-center gap-1.5">
                        <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
                          <line x1="11" y1="6.5" x2="2" y2="6.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
                          <polyline points="5,3 2,6.5 5,10" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                        traxlone
                      </button>
                    </Tooltip.Trigger>
                    <Tooltip.Portal>
                      <Tooltip.Content className="bg-card border border-border-subtle text-warm-gray font-mono text-xs px-2 py-1 rounded-handcrafted-sm shadow-paper-2 z-50" sideOffset={6}>
                        Back to home
                      </Tooltip.Content>
                    </Tooltip.Portal>
                  </Tooltip.Root>
                  <Tooltip.Root>
                    <Tooltip.Trigger asChild>
                      <button onClick={() => setCmdOpen(true)} className="text-border-subtle hover:text-warm-gray transition-colors p-0.5">
                        <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                          <circle cx="6" cy="6" r="4" stroke="currentColor" strokeWidth="1.2"/>
                          <line x1="9.2" y1="9.2" x2="13" y2="13" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
                        </svg>
                      </button>
                    </Tooltip.Trigger>
                    <Tooltip.Portal>
                      <Tooltip.Content className="bg-card border border-border-subtle text-warm-gray font-mono text-xs px-2 py-1 rounded-handcrafted-sm shadow-paper-2 z-50" sideOffset={6}>
                        Search (Ctrl+K)
                      </Tooltip.Content>
                    </Tooltip.Portal>
                  </Tooltip.Root>
                </div>

                <div className="flex-1 overflow-y-auto py-2 px-2">
                  <p className="font-mono text-xs text-border-subtle px-2 py-2 uppercase tracking-wider">Projects</p>
                  <AnimatePresence>
                    {projects.map((p) => (
                      <motion.div key={p.id} variants={fadeUp} initial="hidden" animate="visible" exit="exit" className="group relative">
                        <button onClick={() => { setActiveProject(p); setTasks([]) }}
                          className={['w-full text-left px-3 py-2.5 rounded-handcrafted-md font-mono text-xs transition-all',
                            activeProject?.id === p.id ? 'bg-hover-state text-off-white' : 'text-warm-gray hover:bg-hover-state hover:text-off-white'].join(' ')}>
                          <span className="truncate block pr-5">{p.name}</span>
                        </button>
                        <div className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity">
                          <DropdownMenu.Root>
                            <DropdownMenu.Trigger asChild>
                              <button className="text-border-subtle hover:text-warm-gray p-1 transition-colors">
                                <svg width="11" height="11" viewBox="0 0 11 11" fill="none">
                                  <circle cx="5.5" cy="1.5" r="1" fill="currentColor"/>
                                  <circle cx="5.5" cy="5.5" r="1" fill="currentColor"/>
                                  <circle cx="5.5" cy="9.5" r="1" fill="currentColor"/>
                                </svg>
                              </button>
                            </DropdownMenu.Trigger>
                            <DropdownMenu.Portal>
                              <DropdownMenu.Content className="bg-surface border border-border-subtle rounded-handcrafted-md shadow-paper-3 py-1 min-w-[130px] z-50" sideOffset={4}>
                                <DropdownMenu.Item onSelect={() => deleteProject(p.id)}
                                  className="font-mono text-xs text-terra-cotta px-3 py-2 cursor-pointer hover:bg-hover-state outline-none transition-colors">
                                  Delete project
                                </DropdownMenu.Item>
                              </DropdownMenu.Content>
                            </DropdownMenu.Portal>
                          </DropdownMenu.Root>
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                  {projects.length === 0 && <p className="font-mono text-xs text-border-subtle px-3 py-4 opacity-50">No projects yet.</p>}
                </div>

                <div className="px-3 py-4 border-t border-border-subtle border-opacity-20 flex-shrink-0">
                  <Dialog.Root open={dialogOpen} onOpenChange={setDialogOpen}>
                    <Dialog.Trigger asChild>
                      <button className="w-full font-mono text-xs text-warm-gray border border-border-subtle hover:border-gold-muted hover:text-gold-muted px-3 py-2.5 rounded-handcrafted-sm transition-all duration-200 ease-spring">
                        + New project
                      </button>
                    </Dialog.Trigger>
                    <Dialog.Portal>
                      <Dialog.Overlay className="fixed inset-0 bg-modal-backdrop backdrop-blur-sm z-50" />
                      <Dialog.Content aria-describedby={undefined}
                        className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-md mx-4 bg-surface border border-border-subtle rounded-handcrafted-lg shadow-paper-3 p-6 flex flex-col gap-5">
                        <Dialog.Title className="font-display text-xl text-off-white">New Project</Dialog.Title>
                        <div className="flex flex-col gap-4">
                          <div className="flex flex-col gap-1.5">
                            <label className="font-mono text-xs text-border-subtle">Name</label>
                            <input value={newName} onChange={(e) => setNewName(e.target.value)}
                              onKeyDown={(e) => e.key === 'Enter' && createProject()}
                              placeholder="Project name…" autoFocus
                              className="bg-transparent border-b border-border-subtle text-off-white font-mono text-sm px-0 py-2 outline-none focus:border-gold-accent transition-colors rounded-none placeholder:text-border-subtle"/>
                          </div>
                          <div className="flex flex-col gap-1.5">
                            <label className="font-mono text-xs text-border-subtle">Description</label>
                            <input value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="Optional…"
                              className="bg-transparent border-b border-border-subtle text-off-white font-mono text-sm px-0 py-2 outline-none focus:border-gold-accent transition-colors rounded-none placeholder:text-border-subtle"/>
                          </div>
                        </div>
                        <div className="flex justify-end gap-3 pt-1">
                          <Dialog.Close asChild>
                            <button className="font-mono text-xs text-warm-gray px-4 py-2 rounded-handcrafted-sm hover:text-off-white transition-colors">Cancel</button>
                          </Dialog.Close>
                          <button onClick={createProject}
                            className="font-mono text-xs bg-gold-accent text-deep-brown px-5 py-2 rounded-handcrafted-sm shadow-paper-1 hover:shadow-paper-2 hover:-translate-y-px transition-all duration-200 ease-spring">
                            Create
                          </button>
                        </div>
                      </Dialog.Content>
                    </Dialog.Portal>
                  </Dialog.Root>
                </div>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>

        {/* Main */}
        <div className="relative z-10 flex flex-col flex-1 min-w-0 h-screen overflow-hidden">

          {/* Topbar */}
          <div className="flex items-center justify-between px-4 sm:px-6 pt-4 pb-3 border-b border-border-subtle border-opacity-20 flex-shrink-0 gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <button onClick={() => setSidebarOpen((v) => !v)} className="text-border-subtle hover:text-warm-gray transition-colors flex-shrink-0 p-1">
                <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
                  <line x1="1" y1="3.5"  x2="14" y2="3.5"  stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
                  <line x1="1" y1="7.5"  x2="14" y2="7.5"  stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
                  <line x1="1" y1="11.5" x2="14" y2="11.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
                </svg>
              </button>
              {!sidebarOpen && (
                <Tooltip.Root>
                  <Tooltip.Trigger asChild>
                    <button onClick={() => router.push('/')} className="text-border-subtle hover:text-warm-gray transition-colors flex-shrink-0 p-1">
                      <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
                        <line x1="13" y1="7.5" x2="2" y2="7.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
                        <polyline points="5.5,3.5 2,7.5 5.5,11.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                    </button>
                  </Tooltip.Trigger>
                  <Tooltip.Portal>
                    <Tooltip.Content className="bg-card border border-border-subtle text-warm-gray font-mono text-xs px-2 py-1 rounded-handcrafted-sm shadow-paper-2 z-50" sideOffset={6}>
                      Back to home
                    </Tooltip.Content>
                  </Tooltip.Portal>
                </Tooltip.Root>
              )}
              <h1 className="font-display text-base sm:text-lg text-off-white truncate">
                {activeProject?.name ?? 'No project selected'}
              </h1>
              {activeProject?.description && (
                <span className="hidden lg:inline font-mono text-xs text-border-subtle truncate max-w-xs opacity-60">
                  — {activeProject.description}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              {activeProject && (
                <div className="flex border border-border-subtle rounded-handcrafted-sm overflow-hidden">
                  <button onClick={() => setCurrentView('board')}
                    className={['font-mono text-xs px-3 py-1.5 transition-colors',
                      currentView === 'board' ? 'bg-hover-state text-off-white' : 'text-border-subtle hover:text-warm-gray'].join(' ')}>
                    Board
                  </button>
                  <button onClick={() => setCurrentView('calendar')}
                    className={['font-mono text-xs px-3 py-1.5 border-l border-border-subtle transition-colors',
                      currentView === 'calendar' ? 'bg-hover-state text-off-white' : 'text-border-subtle hover:text-warm-gray'].join(' ')}>
                    Calendar
                  </button>
                </div>
              )}

              <Tooltip.Root>
                <Tooltip.Trigger asChild>
                  <button
                    onClick={async () => {
                      const granted = await requestNotificationPermission()
                      setNotifGranted(granted)
                      if (granted) { toast.success('Notifications enabled'); checkDeadlineNotifications(tasks) }
                      else toast.error('Notifications blocked — allow in browser settings')
                    }}
                    className={['p-1.5 rounded-handcrafted-sm border transition-colors',
                      notifGranted ? 'border-gold-muted text-gold-muted' : 'border-border-subtle text-border-subtle hover:text-warm-gray'].join(' ')}
                  >
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                      <path d="M7 1.5C4.8 1.5 3 3.3 3 5.5V9L1.5 10.5H12.5L11 9V5.5C11 3.3 9.2 1.5 7 1.5Z" stroke="currentColor" strokeWidth="1.2" fill="none"/>
                      <line x1="5.5" y1="12" x2="8.5" y2="12" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
                    </svg>
                  </button>
                </Tooltip.Trigger>
                <Tooltip.Portal>
                  <Tooltip.Content className="bg-card border border-border-subtle text-warm-gray font-mono text-xs px-2 py-1 rounded-handcrafted-sm shadow-paper-2 z-50" sideOffset={6}>
                    {notifGranted ? 'Notifications on' : 'Enable notifications'}
                  </Tooltip.Content>
                </Tooltip.Portal>
              </Tooltip.Root>

              <button onClick={() => setCmdOpen(true)}
                className="hidden sm:flex items-center gap-2 font-mono text-xs text-border-subtle border border-border-subtle px-3 py-1.5 rounded-handcrafted-sm hover:border-warm-gray hover:text-warm-gray transition-all">
                <span>Search</span><kbd className="opacity-50 text-xs">⌘K</kbd>
              </button>
            </div>
          </div>

          {/* Content */}
          {!activeProject ? (
            <div className="flex-1 flex items-center justify-center">
              <div className="flex flex-col items-center gap-4">
                <svg width="44" height="44" viewBox="0 0 44 44" fill="none" className="stroke-warm-gray opacity-25">
                  <rect x="5" y="9" width="34" height="26" rx="4" strokeWidth="1.4"/>
                  <line x1="17" y1="9" x2="17" y2="35" strokeWidth="1.4"/>
                  <line x1="27" y1="9" x2="27" y2="35" strokeWidth="1.4"/>
                </svg>
                <p className="font-mono text-xs text-border-subtle opacity-60">Create a project to get started</p>
              </div>
            </div>
          ) : currentView === 'calendar' ? (
            <CalendarView tasks={tasks} onSelect={setSelectedTask} />
          ) : (
            <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
              <div className="flex-1 flex overflow-hidden">
                <div className="flex flex-1 overflow-x-auto min-w-[600px]">
                  {COLUMNS.map((col) => {
                    const colTasks     = tasksByStatus(col.id)
                    const nextActionId = col.id === 'doing' && colTasks.length > 0 ? colTasks[0].id : null
                    return (
                      <div key={col.id}
                        className="flex-1 flex flex-col border-r border-border-subtle border-opacity-15 last:border-r-0 bg-surface bg-noise-subtle min-w-[200px]">
                        <div className="flex items-center justify-between px-4 pt-4 pb-3 flex-shrink-0">
                          <div className="flex items-center gap-2">
                            <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${COLUMN_DOT[col.id]}`} />
                            <span className={`font-mono text-xs uppercase tracking-widest ${COLUMN_ACCENT[col.id]}`}>{col.label}</span>
                          </div>
                          <span className="font-mono text-xs text-border-subtle opacity-50">{colTasks.length}</span>
                        </div>
                        <DroppableColumn status={col.id}>
                          <SortableContext items={colTasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
                            <div className="flex flex-col gap-2 pt-0.5 min-h-[60px]">
                              <AnimatePresence>
                                {colTasks.map((task) => (
                                  <SortableTaskCard key={task.id} task={task}
                                    isNextAction={task.id === nextActionId}
                                    onSelect={setSelectedTask} onDelete={handleDeleteTask}/>
                                ))}
                              </AnimatePresence>
                              {colTasks.length === 0 && <EmptyState />}
                            </div>
                          </SortableContext>
                        </DroppableColumn>
                        <div className="px-3 pb-3 pt-2 flex-shrink-0 border-t border-border-subtle border-opacity-10">
                          <QuickAdd status={col.id} projectId={activeProject.id} onAdd={handleAddTask} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
              <DragOverlay dropAnimation={null}>
                {activeDragTask && (
                  <div className="bg-card border border-gold-accent shadow-paper-3 rounded-handcrafted-md px-4 py-3.5 w-56 rotate-tilt-2 opacity-90 cursor-grabbing">
                    <p className="font-display text-sm text-off-white leading-snug">{activeDragTask.title}</p>
                  </div>
                )}
              </DragOverlay>
            </DndContext>
          )}
        </div>

        {/* Detail Panel */}
        <AnimatePresence>
          {selectedTask && (
            <>
              <motion.div key="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                className="fixed inset-0 z-30 bg-void-black opacity-50" onClick={() => setSelectedTask(null)} />
              <DetailPanel key={selectedTask.id} task={selectedTask}
                onClose={() => setSelectedTask(null)} onUpdate={handleUpdateTask} />
            </>
          )}
        </AnimatePresence>

        {/* Command Palette */}
        <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)}
          projects={projects} tasks={tasks}
          onSelectProject={(p) => { setActiveProject(p); setTasks([]) }} />
      </div>
    </Tooltip.Provider>
  )
}