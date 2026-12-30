import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { ImagePlus, MapPin, X } from 'lucide-react';
import { createTicket } from '../../api/helpdeskApi';
import { compressImage } from '../../utils/compressImage';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';
import { errorText } from './shared';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

function NewTicket({ onCreated }) {
  const { pathname } = useLocation();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [image, setImage] = useState(null); // { file, preview }
  const create = useMutation({
    mutationFn: async () =>
      createTicket({ title, description, page: pathname, image: image ? await compressImage(image.file) : undefined }),
    onSuccess: ({ ticket }) => onCreated(ticket),
  });

  useEffect(() => () => image && URL.revokeObjectURL(image.preview), [image]);

  const pick = (file) => {
    if (file && IMAGE_TYPES.includes(file.type)) setImage({ file, preview: URL.createObjectURL(file) });
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate();
      }}
      // Ctrl+V screenshot langsung nempel jadi lampiran
      onPaste={(e) => {
        const file = [...e.clipboardData.files].find((f) => IMAGE_TYPES.includes(f.type));
        if (file) {
          e.preventDefault();
          pick(file);
        }
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="hd-title">Judul</Label>
        <Input id="hd-title" placeholder="Contoh: Jadwal PM line tidak muncul" maxLength={120} required value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="hd-desc">Apa yang terjadi?</Label>
        <Textarea id="hd-desc" placeholder="Ceritakan langkahnya dan hasil yang seharusnya" rows={4} maxLength={3500} required value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>

      {image ? (
        <div className="relative overflow-hidden rounded-lg border border-border bg-muted">
          <img src={image.preview} alt="Pratinjau screenshot" className="mx-auto max-h-44 object-contain" />
          <Button type="button" variant="outline" className="absolute right-2 top-2 h-8 w-8 bg-card p-0" aria-label="Hapus screenshot" onClick={() => setImage(null)}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      ) : (
        <label
          className="flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed border-border px-4 py-5 text-center text-sm text-muted-foreground hover:border-primary hover:bg-muted focus-within:border-primary"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            pick(e.dataTransfer.files[0]);
          }}
        >
          <ImagePlus className="h-5 w-5" />
          <span className="font-medium text-foreground">Tambah screenshot</span>
          <span>Klik, seret gambar ke sini, atau tekan Ctrl+V</span>
          <input type="file" accept={IMAGE_TYPES.join(',')} className="sr-only" onChange={(e) => pick(e.target.files[0])} />
        </label>
      )}

      {create.isError && <p role="alert" className="m-0 text-sm text-destructive">{errorText(create.error)}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <MapPin className="h-3.5 w-3.5" /> Halaman {pathname} ikut terkirim
        </span>
        <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Mengirim...' : 'Kirim tiket'}</Button>
      </div>
    </form>
  );
}

export default NewTicket;
