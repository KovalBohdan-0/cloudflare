import UploadForm from '@/components/UploadForm';

export const metadata = {
  title: 'Upload Image — Edge Gallery',
  description: 'Upload a new image to the Edge Gallery stored on Cloudflare R2',
};

export default function UploadPage() {
  return (
    <main className="container" style={{ maxWidth: 600 }}>
      <h1 style={{ fontSize: '1.75rem', fontWeight: 700, marginBottom: '0.5rem' }}>
        Upload Image
      </h1>
      <p style={{ color: '#888', marginBottom: '2rem', fontSize: '0.875rem' }}>
        The image is uploaded to Cloudflare R2. Metadata is stored in D1 (SQLite at the edge).
      </p>
      <UploadForm />
    </main>
  );
}
