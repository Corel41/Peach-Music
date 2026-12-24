import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'admin_repository.dart';
import 'catalogue_screen.dart';
import 'dashboard_screen.dart';
import 'jobs_screen.dart';
import 'users_screen.dart';

/// Login form followed by an admin check. Non-admins see only the staff-only
/// message and no data.
class AdminGate extends StatefulWidget {
  const AdminGate({super.key, required this.repository});

  final AdminRepository repository;

  @override
  State<AdminGate> createState() => _AdminGateState();
}

class _AdminGateState extends State<AdminGate> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _checking = true;
  bool _busy = false;
  bool _signedIn = false;
  bool _isAdmin = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _check();
  }

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _check() async {
    final email = widget.repository.currentUserEmail;
    if (email == null) {
      if (mounted) {
        setState(() {
          _checking = false;
          _signedIn = false;
          _isAdmin = false;
        });
      }
      return;
    }
    try {
      final admin = await widget.repository.isAdmin();
      if (mounted) {
        setState(() {
          _checking = false;
          _signedIn = true;
          _isAdmin = admin;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _checking = false;
          _signedIn = true;
          _isAdmin = false;
        });
      }
    }
  }

  Future<void> _submit() async {
    if (_busy) return;
    final email = _email.text.trim();
    final password = _password.text;
    if (email.isEmpty || password.isEmpty) {
      setState(() => _error = 'Enter your email and password');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.repository.signIn(email, password);
      if (!mounted) return;
      await _check();
    } on AuthException catch (error) {
      if (mounted) {
        final message = error.message.toLowerCase();
        setState(() {
          _error = (message.contains('invalid login') || message.contains('invalid credentials'))
              ? 'Email or password is incorrect'
              : 'Could not sign in. Check your connection and try again.';
        });
      }
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not sign in. Try again.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _signOut() async {
    try {
      await widget.repository.signOut();
    } catch (_) {
      // Local sign-out state is cleared anyway.
    }
    if (!mounted) return;
    setState(() {
      _signedIn = false;
      _isAdmin = false;
      _error = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    if (_checking) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    if (!_signedIn) return _buildLogin(context);
    if (!_isAdmin) return _buildStaffOnly(context);
    return _AdminShell(repository: widget.repository, onSignOut: _signOut);
  }

  Widget _buildLogin(BuildContext context) {
    return Scaffold(
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 400),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'Peach Music Admin',
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 8),
                const Text(
                  'Staff sign in',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Color(0xFFA4A4AE)),
                ),
                const SizedBox(height: 24),
                TextField(
                  key: const Key('admin-email'),
                  controller: _email,
                  keyboardType: TextInputType.emailAddress,
                  decoration: const InputDecoration(labelText: 'Email'),
                ),
                const SizedBox(height: 12),
                TextField(
                  key: const Key('admin-password'),
                  controller: _password,
                  obscureText: true,
                  decoration: const InputDecoration(labelText: 'Password'),
                  onSubmitted: (_) => _submit(),
                ),
                if (_error != null) ...[
                  const SizedBox(height: 12),
                  Text(_error!, style: const TextStyle(color: Color(0xFFF27777))),
                ],
                const SizedBox(height: 20),
                FilledButton(
                  key: const Key('admin-signin'),
                  onPressed: _busy ? null : _submit,
                  child: _busy
                      ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                      : const Text('Sign in'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildStaffOnly(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.lock_outline_rounded, size: 56, color: Color(0xFFA4A4AE)),
              const SizedBox(height: 16),
              Text(
                'This area is for Peach Music staff',
                key: const Key('admin-staff-only'),
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 8),
              const Text(
                'Your account does not have admin access.',
                textAlign: TextAlign.center,
                style: TextStyle(color: Color(0xFFA4A4AE)),
              ),
              const SizedBox(height: 20),
              OutlinedButton(
                key: const Key('admin-staff-signout'),
                onPressed: _signOut,
                child: const Text('Sign out'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _AdminShell extends StatelessWidget {
  const _AdminShell({required this.repository, required this.onSignOut});

  final AdminRepository repository;
  final VoidCallback onSignOut;

  @override
  Widget build(BuildContext context) {
    final email = repository.currentUserEmail ?? '';
    return DefaultTabController(
      length: 4,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Peach Music Admin'),
          actions: [
            if (email.isNotEmpty)
              Center(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  child: Text(email, style: const TextStyle(color: Color(0xFFA4A4AE), fontSize: 12)),
                ),
              ),
            IconButton(
              key: const Key('admin-signout'),
              tooltip: 'Sign out',
              onPressed: onSignOut,
              icon: const Icon(Icons.logout_rounded),
            ),
          ],
          bottom: const TabBar(
            isScrollable: true,
            tabs: [
              Tab(text: 'Dashboard'),
              Tab(text: 'Jobs'),
              Tab(text: 'Catalogue'),
              Tab(text: 'Users'),
            ],
          ),
        ),
        body: TabBarView(
          children: [
            DashboardScreen(repository: repository),
            JobsScreen(repository: repository),
            CatalogueScreen(repository: repository),
            UsersScreen(repository: repository),
          ],
        ),
      ),
    );
  }
}
