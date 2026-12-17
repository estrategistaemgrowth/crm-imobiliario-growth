-- Cria bucket público de avatares
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('avatars', 'avatars', true, 5242880, ARRAY['image/jpeg','image/png','image/webp','image/gif'])
ON CONFLICT (id) DO UPDATE SET public = true, file_size_limit = 5242880;

-- Permite qualquer usuário autenticado ver avatares
CREATE POLICY "Avatares são públicos" ON storage.objects
FOR SELECT USING (bucket_id = 'avatars');

-- Usuário pode fazer upload do próprio avatar (pasta = seu user_id)
CREATE POLICY "Usuário pode enviar avatar" ON storage.objects
FOR INSERT WITH CHECK (
  bucket_id = 'avatars' AND
  auth.uid()::text = (storage.foldername(name))[1]
);

-- Usuário pode atualizar (upsert) o próprio avatar
CREATE POLICY "Usuário pode atualizar avatar" ON storage.objects
FOR UPDATE USING (
  bucket_id = 'avatars' AND
  auth.uid()::text = (storage.foldername(name))[1]
);

-- Usuário pode deletar o próprio avatar
CREATE POLICY "Usuário pode deletar avatar" ON storage.objects
FOR DELETE USING (
  bucket_id = 'avatars' AND
  auth.uid()::text = (storage.foldername(name))[1]
);