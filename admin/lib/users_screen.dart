import 'package:flutter/material.dart';

import 'admin_repository.dart';

/// Profiles list with simple paging.
class UsersScreen extends StatefulWidget {
  const UsersScreen({super.key, required this.repository});

  final AdminRepository repository;

  @override
  State<UsersScreen> createState() => _UsersScreenState();
}

class _UsersScreenState extends State<UsersScreen> {
  int _page = 0;
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _users = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final users = await widget.repository.users(page: _page);
      if (!mounted) return;
      setState(() {
        _users = users;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load users';
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(_error!),
            const SizedBox(height: 12),
            OutlinedButton(onPressed: _load, child: const Text('Try again')),
          ],
        ),
      );
    }
    if (_users.isEmpty) return const Center(child: Text('No users yet'));
    return ListView.separated(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
      itemCount: _users.length + 1,
      separatorBuilder: (_, __) => const Divider(height: 1),
      itemBuilder: (context, index) {
        if (index == _users.length) {
          return Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton(
                  onPressed: _page == 0 ? null : () {
                    _page--;
                    _load();
                  },
                  child: const Text('Previous'),
                ),
                Text('Page ${_page + 1}'),
                TextButton(
                  onPressed: _users.length < 25 ? null : () {
                    _page++;
                    _load();
                  },
                  child: const Text('Next'),
                ),
              ],
            ),
          );
        }
        final user = _users[index];
        final displayName = (user['display_name'] as String?)?.trim();
        final username = (user['username'] as String?)?.trim();
        return ListTile(
          contentPadding: EdgeInsets.zero,
          leading: CircleAvatar(
            backgroundColor: const Color(0xFF24242C),
            child: Text((displayName == null || displayName.isEmpty) ? '?' : displayName.characters.first.toUpperCase()),
          ),
          title: Text((displayName == null || displayName.isEmpty) ? 'Peach listener' : displayName),
          subtitle: Text(
            '${username == null || username.isEmpty ? 'no username' : '@$username'} • ${user['id']}',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(color: Color(0xFFA4A4AE), fontSize: 12),
          ),
        );
      },
    );
  }
}
