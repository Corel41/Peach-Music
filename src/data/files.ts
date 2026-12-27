import { Platform } from 'react-native';

// Chép file người dùng chọn (ảnh, video...) vào thư mục riêng của app, để xoá file gốc trong máy thì app vẫn còn.
// Mỗi lần chép dùng tên mới, để ảnh/video hiển thị không bị dính bộ nhớ đệm của file cũ.
export async function copyIntoApp(src: string, folder: string, prefix: string): Promise<string> {
  if (Platform.OS === 'web') return src;
  const { Directory, File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  const dir = new Directory(Paths.document, folder);
  if (!dir.exists) dir.create({ intermediates: true });
  const ext = (src.split('?')[0].split('.').pop() || 'bin').toLowerCase();
  const dest = new File(dir, `${prefix}-${Date.now()}.${ext}`);
  await new File(src).copy(dest); // chép bất đồng bộ: video vài chục MB cũng không làm đơ app
  return dest.uri;
}

// Xoá file đã chép (chỉ xoá file nằm trong thư mục của app)
export function deleteAppFile(uri: string) {
  if (Platform.OS === 'web' || !uri) return;
  try {
    const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
    if (!uri.startsWith(Paths.document.uri)) return;
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {}
}

// A file the app saved earlier is remembered by its full path, and on iOS that path holds the app's container id, which
// changes when a new build is installed. The file is still there, under the new container: point the saved path at the
// current Documents folder. (10/12/2026: after installing a new Lab build the photo background was "no such file".)
export function rebaseAppFile(uri: string): string {
  if (Platform.OS === 'web' || !uri || !uri.startsWith('file://')) return uri;
  try {
    const { Paths } = require('expo-file-system') as typeof import('expo-file-system');
    const root = Paths.document.uri.replace(/\/+$/, '');
    if (uri.startsWith(root + '/')) return uri;
    const at = uri.indexOf('/Documents/');
    return at < 0 ? uri : root + uri.slice(at + '/Documents'.length);
  } catch {
    return uri;
  }
}
