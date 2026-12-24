import React from 'react'
import { Modal } from './Modal'

interface ConfirmDialogProps {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'danger' | 'primary'
  loading?: boolean
  onConfirm: () => void
  onCancel: () => void
  children?: React.ReactNode
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  loading = false,
  onConfirm,
  onCancel,
  children,
}: ConfirmDialogProps) {
  return (
    <Modal
      open={open}
      title={title}
      description={description}
      onClose={loading ? () => {} : onCancel}
      maxWidthClass="max-w-md"
      dismissOnBackdrop={!loading}
      footer={
        <>
          <button type="button" disabled={loading} onClick={onCancel} className="btn-secondary">
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={tone === 'danger' ? 'btn-danger' : 'btn-primary'}
          >
            {loading ? 'Working...' : confirmLabel}
          </button>
        </>
      }
    >
      {children || (
        <p className="text-xs font-medium text-slate-600">
          Please confirm you want to proceed with this action.
        </p>
      )}
    </Modal>
  )
}
