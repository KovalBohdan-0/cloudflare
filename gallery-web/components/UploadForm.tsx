'use client';

 import { useActionState, useRef } from 'react';
import { uploadImageAction, type UploadState } from '@/app/actions';

// Initial state matches the UploadState interface from actions.ts (all optional)
const initialState: UploadState = {};

export default function UploadForm() {
  const formRef = useRef<HTMLFormElement>(null);

  // useActionState wires the Server Action to the form and gives us reactive state
  const [state, formAction, isPending] = useActionState(
    uploadImageAction,
    initialState,
  );

  // Clear the form on success so the user can upload another image
  if (state.success && formRef.current?.querySelector('input[type="file"]')) {
    formRef.current.reset();
  }

  return (
    <form ref={formRef} action={formAction} encType="multipart/form-data">
      <div className="form-group">
        <label className="form-label" htmlFor="file">
          Image file <span style={{ color: '#888' }}>(JPEG, PNG, GIF, WebP, AVIF — max 10 MB)</span>
        </label>
        <input
          id="file"
          name="image"
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp,image/avif"
          required
          className="form-input"
        />
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="description">
          Description <span style={{ color: '#888' }}>(optional)</span>
        </label>
        <input
          id="description"
          name="description"
          type="text"
          maxLength={200}
          placeholder="A short description of the image"
          className="form-input"
        />
      </div>

      <button type="submit" disabled={isPending} className="btn btn-primary">
        {isPending ? 'Uploading…' : 'Upload Image'}
      </button>

      {/* Render feedback from the Server Action */}
      {state.error && (
        <div className="alert alert-error">{state.error}</div>
      )}
      {state.success && (
        <div className="alert alert-success">
          Image uploaded successfully!
          {state.id != null && (
            <>
              {' — '}
              <a href={`/gallery/${state.id}`} style={{ color: 'inherit', fontWeight: 600 }}>
                View image
              </a>
            </>
          )}
        </div>
      )}
    </form>
  );
}
