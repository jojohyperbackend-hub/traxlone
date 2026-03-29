import { NextRequest, NextResponse } from 'next/server'
import pool from '@/database/config'
import type { RowDataPacket, ResultSetHeader } from 'mysql2'

export interface Project {
  id:          number
  type:        'project'
  name:        string
  description: string
  created_at:  string
  updated_at:  string
}

export interface Task {
  id:         number
  type:       'task'
  project_id: number
  title:      string
  status:     'idea' | 'doing' | 'done'
  position:   number
  deadline:   string | null   // ← tambah field ini
  created_at: string
  updated_at: string
}

export interface ApiResponse<T> {
  success: boolean
  data?:   T
  error?:  string
}

interface RequestBody {
  action?:      string
  id?:          number
  project_id?:  number
  name?:        string
  description?: string
  title?:       string
  status?:      'idea' | 'doing' | 'done'
  position?:    number
  deadline?:    string | null   // ← tambah field ini
  tasks?:       { id: number; position: number }[]
}

const TASK_SELECT = `
  SELECT id, type, project_id, title, status,
         COALESCE(position, 0) AS position,
         deadline,
         DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%sZ') AS created_at,
         DATE_FORMAT(updated_at, '%Y-%m-%dT%H:%i:%sZ') AS updated_at
  FROM traxlone
`

const PROJECT_SELECT = `
  SELECT id, type, name,
         COALESCE(description, '') AS description,
         DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%sZ') AS created_at,
         DATE_FORMAT(updated_at, '%Y-%m-%dT%H:%i:%sZ') AS updated_at
  FROM traxlone
`

// ── GET ──────────────────────────────────────────────────────────────────

export async function GET(req: NextRequest): Promise<NextResponse<ApiResponse<Project[] | Task[]>>> {
  const { searchParams } = new URL(req.url)
  const type       = searchParams.get('type')
  const project_id = searchParams.get('project_id')

  try {
    if (type === 'projects') {
      const [rows] = await pool.query<RowDataPacket[]>(
        PROJECT_SELECT + `WHERE type = 'project' ORDER BY created_at DESC`
      )
      return NextResponse.json({ success: true, data: rows as Project[] })
    }
    if (type === 'tasks' && project_id) {
      const [rows] = await pool.query<RowDataPacket[]>(
        TASK_SELECT + `WHERE type = 'task' AND project_id = ? ORDER BY position ASC`,
        [Number(project_id)]
      )
      return NextResponse.json({ success: true, data: rows as Task[] })
    }
    return NextResponse.json({ success: false, error: 'Invalid params' }, { status: 400 })
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : 'Unknown' }, { status: 500 })
  }
}

// ── POST ─────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest): Promise<NextResponse<ApiResponse<Project | Task>>> {
  let body: RequestBody = {}
  try { body = (await req.json()) as RequestBody } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 })
  }

  const action      = body.action ?? ''
  const name        = (body.name        ?? '').trim()
  const description = (body.description ?? '').trim()
  const title       = (body.title       ?? '').trim()
  const project_id  = body.project_id   ?? null
  const status      = body.status       ?? 'idea'

  try {
    if (action === 'create_project') {
      if (!name) return NextResponse.json({ success: false, error: 'Name required' }, { status: 422 })
      const [result] = await pool.query<ResultSetHeader>(
        `INSERT INTO traxlone (type, name, description) VALUES ('project', ?, ?)`, [name, description]
      )
      const [rows] = await pool.query<RowDataPacket[]>(PROJECT_SELECT + `WHERE id = ?`, [result.insertId])
      return NextResponse.json({ success: true, data: rows[0] as Project }, { status: 201 })
    }

    if (action === 'create_task') {
      if (!title)      return NextResponse.json({ success: false, error: 'Title required' },      { status: 422 })
      if (!project_id) return NextResponse.json({ success: false, error: 'project_id required' }, { status: 422 })
      const [pos] = await pool.query<RowDataPacket[]>(
        `SELECT COALESCE(MAX(position), -1) AS max_pos FROM traxlone WHERE type = 'task' AND project_id = ? AND status = ?`,
        [project_id, status]
      )
      const nextPos = (Number(pos[0]?.max_pos) ?? -1) + 1
      const [result] = await pool.query<ResultSetHeader>(
        `INSERT INTO traxlone (type, project_id, title, status, position) VALUES ('task', ?, ?, ?, ?)`,
        [project_id, title, status, nextPos]
      )
      const [rows] = await pool.query<RowDataPacket[]>(TASK_SELECT + `WHERE id = ?`, [result.insertId])
      return NextResponse.json({ success: true, data: rows[0] as Task }, { status: 201 })
    }

    return NextResponse.json({ success: false, error: `Unknown action: ${action}` }, { status: 400 })
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : 'Unknown' }, { status: 500 })
  }
}

// ── PUT ──────────────────────────────────────────────────────────────────

export async function PUT(req: NextRequest): Promise<NextResponse<ApiResponse<Project | Task | null>>> {
  let body: RequestBody = {}
  try { body = (await req.json()) as RequestBody } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 })
  }

  const action = body.action ?? ''

  try {
    if (action === 'update_project') {
      const { id } = body
      const name = (body.name ?? '').trim()
      const desc = (body.description ?? '').trim()
      if (!id)   return NextResponse.json({ success: false, error: 'id required' },   { status: 422 })
      if (!name) return NextResponse.json({ success: false, error: 'name required' }, { status: 422 })
      await pool.query<ResultSetHeader>(
        `UPDATE traxlone SET name = ?, description = ?, updated_at = NOW() WHERE id = ? AND type = 'project'`,
        [name, desc, id]
      )
      const [rows] = await pool.query<RowDataPacket[]>(PROJECT_SELECT + `WHERE id = ?`, [id])
      return NextResponse.json({ success: true, data: rows[0] as Project })
    }

    if (action === 'update_task') {
      const { id, status, position, deadline } = body
      const title = (body.title ?? '').trim()
      if (!id)    return NextResponse.json({ success: false, error: 'id required' },    { status: 422 })
      if (!title) return NextResponse.json({ success: false, error: 'title required' }, { status: 422 })
      await pool.query<ResultSetHeader>(
        `UPDATE traxlone SET title = ?, status = ?, position = ?, deadline = ?, updated_at = NOW() WHERE id = ? AND type = 'task'`,
        [title, status ?? 'idea', position ?? 0, deadline ?? null, id]
      )
      const [rows] = await pool.query<RowDataPacket[]>(TASK_SELECT + `WHERE id = ?`, [id])
      return NextResponse.json({ success: true, data: rows[0] as Task })
    }

    if (action === 'reorder_tasks') {
      const tasks = body.tasks ?? []
      if (tasks.length > 0) {
        await Promise.all(tasks.map(({ id, position }) =>
          pool.query<ResultSetHeader>(
            `UPDATE traxlone SET position = ?, updated_at = NOW() WHERE id = ? AND type = 'task'`,
            [position, id]
          )
        ))
      }
      return NextResponse.json({ success: true, data: null })
    }

    return NextResponse.json({ success: false, error: `Unknown action: ${action}` }, { status: 400 })
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : 'Unknown' }, { status: 500 })
  }
}

// ── DELETE ───────────────────────────────────────────────────────────────

export async function DELETE(req: NextRequest): Promise<NextResponse<ApiResponse<null>>> {
  let body: RequestBody = {}
  try { body = (await req.json()) as RequestBody } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 })
  }

  const action = body.action ?? ''
  const { id } = body
  if (!id) return NextResponse.json({ success: false, error: 'id required' }, { status: 422 })

  try {
    if (action === 'delete_project') {
      await pool.query<ResultSetHeader>(`DELETE FROM traxlone WHERE type = 'task' AND project_id = ?`, [id])
      await pool.query<ResultSetHeader>(`DELETE FROM traxlone WHERE id = ? AND type = 'project'`, [id])
      return NextResponse.json({ success: true, data: null })
    }
    if (action === 'delete_task') {
      await pool.query<ResultSetHeader>(`DELETE FROM traxlone WHERE id = ? AND type = 'task'`, [id])
      return NextResponse.json({ success: true, data: null })
    }
    return NextResponse.json({ success: false, error: `Unknown action: ${action}` }, { status: 400 })
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : 'Unknown' }, { status: 500 })
  }
}