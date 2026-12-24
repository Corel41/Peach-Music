import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:sqflite/sqflite.dart';

/// Local search history. The table is `search_history(query text primary key,
/// searched_at int)` in the on-device SQLite database.
abstract class SearchHistoryStore {
  Future<List<String>> load();

  /// Saves one query and returns the updated newest-first history.
  Future<List<String>> add(String query);

  Future<void> clear();
}

/// Newest first, case-insensitive de-duplication, capped at [limit].
List<String> mergeSearchHistory(List<String> existing, String query, {int limit = 20}) {
  final trimmed = query.trim();
  if (trimmed.isEmpty) return existing.take(limit).toList();
  final lower = trimmed.toLowerCase();
  final next = <String>[
    trimmed,
    ...existing.where((item) => item.toLowerCase() != lower && item.trim().isNotEmpty),
  ];
  return next.take(limit).toList();
}

final searchHistoryStoreProvider = Provider<SearchHistoryStore>((ref) => LocalDb());

class LocalDb implements SearchHistoryStore {
  LocalDb({this.maxEntries = 20});

  final int maxEntries;
  static Database? _database;

  Future<Database> _open() async {
    if (_database != null) return _database!;
    final base = await getDatabasesPath();
    final path = base.endsWith('/') || base.endsWith('\\')
        ? '${base}peach_music.db'
        : '$base/peach_music.db';
    _database = await openDatabase(
      path,
      version: 1,
      onCreate: (db, version) async {
        await db.execute(
          'create table search_history(query text primary key, searched_at integer not null)',
        );
      },
    );
    return _database!;
  }

  @override
  Future<List<String>> load() async {
    final db = await _open();
    final rows = await db.query(
      'search_history',
      columns: ['query'],
      orderBy: 'searched_at desc',
      limit: maxEntries,
    );
    return rows.map((row) => row['query'] as String).toList();
  }

  @override
  Future<List<String>> add(String query) async {
    final trimmed = query.trim();
    if (trimmed.isEmpty) return load();
    final db = await _open();
    await db.insert(
      'search_history',
      {'query': trimmed, 'searched_at': DateTime.now().millisecondsSinceEpoch},
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
    final rows = await db.query(
      'search_history',
      columns: ['query'],
      orderBy: 'searched_at desc',
      limit: maxEntries,
    );
    final keep = rows.map((row) => row['query'] as String).toList();
    if (keep.isNotEmpty) {
      final placeholders = List.filled(keep.length, '?').join(',');
      await db.delete('search_history', where: 'query not in ($placeholders)', whereArgs: keep);
    }
    return keep;
  }

  @override
  Future<void> clear() async {
    final db = await _open();
    await db.delete('search_history');
  }
}
