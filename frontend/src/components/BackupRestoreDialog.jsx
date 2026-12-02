import { useEffect, useRef, useState } from 'react'
import Modal from './ui/Modal'
import Alert from './ui/Alert'
import ConfirmDialog from './ui/ConfirmDialog'
import Icon from './Icon'
import {
  exportBackup,
  getStorageSummary,
  importBackup,
  inspectBackup,
} from '../services/storage/storageManager.js'
import { extractErrorMessage } from '../services/storage/errors.js'

function formatTimestamp(value) {
  if (!value) return 'unknown time'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return date.toLocaleString('en-IN')
}

function backupFileName() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  return `spendwise-backup-${stamp}.json`
}

function summaryText(counts) {
  return `${counts.transactions} transactions, ${counts.categories} categories, ${counts.budgets} budgets, ${counts.savingsGoals} savings goals`
}

export default function BackupRestoreDialog({ open, onClose }) {
  const [summary, setSummary] = useState(null)
  const [pending, setPending] = useState(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const fileInput = useRef(null)

  useEffect(() => {
    if (!open) return
    setPending(null)
    setConfirmOpen(false)
    setBusy(false)
    setNotice('')
    try {
      setSummary(getStorageSummary())
      setError('')
    } catch (err) {
      setSummary(null)
      setError(extractErrorMessage(err))
    }
  }, [open])

  async function handleFile(event) {
    const file = event.target.files && event.target.files[0]
    event.target.value = ''
    if (!file) return
    setError('')
    setNotice('')
    setPending(null)
    try {
      const text = await file.text()
      const info = inspectBackup(text)
      setPending({ text, info, fileName: file.name })
    } catch (err) {
      setError(extractErrorMessage(err))
    }
  }

  function handleExport() {
    setError('')
    setNotice('')
    try {
      const text = exportBackup()
      const blob = new Blob([text], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = backupFileName()
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice('Backup exported. Keep the file somewhere safe.')
    } catch (err) {
      setError(extractErrorMessage(err))
    }
  }

  function handleImport() {
    if (!pending) return
    setBusy(true)
    setError('')
    try {
      importBackup(pending.text)
      setConfirmOpen(false)
      setPending(null)
      setSummary(getStorageSummary())
      setNotice('Backup restored. Reloading the app with the restored data...')
      window.setTimeout(() => window.location.reload(), 800)
    } catch (err) {
      setConfirmOpen(false)
      setError(extractErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Modal
        open={open}
        title="Backup & restore"
        onClose={onClose}
        footer={
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Close
          </button>
        }
      >
        <div className="form-grid">
          <div className="full">
            <p className="text-small text-muted">
              SpendWise stores everything in this browser only. Export a JSON backup before clearing
              site data or switching browsers.
            </p>
          </div>

          {summary ? (
            <div className="full">
              <p className="text-small">
                <strong>Stored locally:</strong> {summaryText(summary)}
              </p>
            </div>
          ) : null}

          {error ? (
            <div className="full">
              <Alert variant="error">{error}</Alert>
            </div>
          ) : null}

          {notice ? (
            <div className="full">
              <Alert variant="success">{notice}</Alert>
            </div>
          ) : null}

          <div className="full">
            <div className="flex items-center gap-8" style={{ flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-primary" onClick={handleExport}>
                <Icon name="inbox" size={16} />
                Export backup
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => fileInput.current?.click()}
              >
                <Icon name="reports" size={16} />
                Choose backup file
              </button>
              <input
                ref={fileInput}
                type="file"
                accept="application/json,.json"
                onChange={handleFile}
                style={{ display: 'none' }}
              />
            </div>
          </div>

          {pending ? (
            <div className="full">
              <Alert variant="info">
                <div>
                  <strong>Ready to restore: {pending.fileName}</strong>
                  <div className="text-small">
                    Backup from {formatTimestamp(pending.info.exportedAt)} containing{' '}
                    {summaryText(pending.info.counts)}.
                  </div>
                </div>
              </Alert>
              <div className="mt-16">
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => setConfirmOpen(true)}
                  disabled={busy}
                >
                  Replace stored data
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        title="Replace stored data"
        message="This replaces all transactions, categories, budgets, goals, and preferences currently in this browser. The action cannot be undone unless you have another backup."
        confirmLabel="Replace data"
        busy={busy}
        onConfirm={handleImport}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  )
}
