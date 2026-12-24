import 'dart:async';

import 'package:flutter/material.dart';

import 'admin_repository.dart';

/// Job list with a status filter, error detail, Retry for failed jobs and
/// auto-refresh from Supabase Realtime.
class JobsScreen extends StatefulWidget {
  const JobsScreen({super.key, required this.repository});

  final AdminRepository repository;

  @override
  State<JobsScreen> createState() => _JobsScreenState();
}

class _JobsScreenState extends State<JobsScreen> {
  static const _statuses = [
    'all',
    'pending',
    'submitted',
    'acquiring',
    'received',
    'validating',
    'processing',
    'uploading',
    'registering',
    'completed',
    'failed',
  ];

  String _status = 'all';
  int _page = 0;
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _jobs = const [];
  Set<String> _busyJobs = const {};
  StreamSubscription<List<Map<String, dynamic>>>? _subscription;

  @override
  void initState() {
    super.initState();
    _load();
    try {
      _subscription = widget.repository.watchJobs().listen(
        (_) {
          if (!_busyJobs.contains('__refreshing')) {
            _load(silent: true);
          }
        },
        onError: (Object error, StackTrace stack) {
          // Realtime is optional; manual refresh still works.
        },
      );
    } catch (_) {
      // Realtime unavailable (no Supabase project in tests).
    }
  }

  @override
  void dispose() {
    _subscription?.cancel();
    super.dispose();
  }

  Future<void> _load({bool silent = false}) async {
    if (!silent && mounted) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final jobs = await widget.repository.listJobs(status: _status, page: _page);
      if (!mounted) return;
      setState(() {
        _jobs = jobs;
        _loading = false;
        _error = null;
      });
    } catch (_) {
      if (!mounted) return;
      if (silent) return;
      setState(() {
        _error = 'Could not load jobs';
        _loading = false;
      });
    }
  }

  Future<void> _retry(Map<String, dynamic> job) async {
    final id = job['id'] as String;
    setState(() => _busyJobs = {..._busyJobs, id});
    try {
      final ok = await widget.repository.retryJob(id);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(ok ? 'Job returned to its last completed stage' : 'This job cannot be retried'),
        ),
      );
      await _load(silent: true);
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not retry the job')),
      );
    } finally {
      if (mounted) setState(() => _busyJobs = {..._busyJobs}..remove(id));
    }
  }

  bool _canRetry(Map<String, dynamic> job) {
    final retryCount = (job['retry_count'] as num?)?.toInt() ?? 0;
    final maxRetries = (job['max_retries'] as num?)?.toInt() ?? 3;
    return job['status'] == 'failed' && retryCount < maxRetries;
  }

  Color _statusColor(String status) {
    if (status == 'completed') return const Color(0xFF69C995);
    if (status == 'failed') return const Color(0xFFF27777);
    if (status == 'pending') return const Color(0xFFA4A4AE);
    return const Color(0xFFFF9B79);
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
          child: Row(
            children: [
              SizedBox(
                width: 220,
                child: DropdownButtonFormField<String>(
                  key: const Key('jobs-status-filter'),
                  value: _status,
                  decoration: const InputDecoration(labelText: 'Status'),
                  items: _statuses.map((status) => DropdownMenuItem(value: status, child: Text(status))).toList(),
                  onChanged: (value) {
                    if (value == null) return;
                    setState(() {
                      _status = value;
                      _page = 0;
                    });
                    _load();
                  },
                ),
              ),
              const SizedBox(width: 12),
              OutlinedButton.icon(
                onPressed: () => _load(),
                icon: const Icon(Icons.refresh_rounded),
                label: const Text('Refresh'),
              ),
              const Spacer(),
              TextButton(
                onPressed: _page == 0 ? null : () {
                  setState(() => _page--);
                  _load();
                },
                child: const Text('Previous'),
              ),
              Text('Page ${_page + 1}'),
              TextButton(
                onPressed: _jobs.length < 25 ? null : () {
                  setState(() => _page++);
                  _load();
                },
                child: const Text('Next'),
              ),
            ],
          ),
        ),
        Expanded(child: _buildBody()),
      ],
    );
  }

  Widget _buildBody() {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(_error!),
            const SizedBox(height: 12),
            OutlinedButton(onPressed: () => _load(), child: const Text('Try again')),
          ],
        ),
      );
    }
    if (_jobs.isEmpty) {
      return const Center(child: Text('No jobs for this filter'));
    }
    return ListView.separated(
      padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
      itemCount: _jobs.length,
      separatorBuilder: (_, __) => const SizedBox(height: 8),
      itemBuilder: (context, index) {
        final job = _jobs[index];
        final id = job['id'] as String;
        final status = (job['status'] as String?) ?? 'pending';
        final retryCount = (job['retry_count'] as num?)?.toInt() ?? 0;
        final maxRetries = (job['max_retries'] as num?)?.toInt() ?? 3;
        final errorCode = job['error_code'] as String?;
        final errorDetail = job['error_detail'] as String?;
        final busy = _busyJobs.contains(id);
        return Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: const Color(0xFF19191F),
            borderRadius: BorderRadius.circular(14),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(
                      color: _statusColor(status).withAlpha(38),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Text(status, style: TextStyle(color: _statusColor(status), fontSize: 12, fontWeight: FontWeight.w600)),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      (job['recording_key'] as String?) ?? 'no recording key',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w600),
                    ),
                  ),
                  Text('retries $retryCount/$maxRetries', style: const TextStyle(color: Color(0xFFA4A4AE), fontSize: 12)),
                ],
              ),
              const SizedBox(height: 6),
              Text('Job $id', style: const TextStyle(color: Color(0xFFA4A4AE), fontSize: 11)),
              if (errorCode != null || errorDetail != null) ...[
                const SizedBox(height: 6),
                Text(
                  [if (errorCode != null) errorCode, if (errorDetail != null) errorDetail].join(': '),
                  style: const TextStyle(color: Color(0xFFF27777), fontSize: 12),
                ),
              ],
              if (_canRetry(job)) ...[
                const SizedBox(height: 8),
                Align(
                  alignment: Alignment.centerRight,
                  child: FilledButton.icon(
                    key: Key('job-retry-$id'),
                    onPressed: busy ? null : () => _retry(job),
                    icon: busy
                        ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))
                        : const Icon(Icons.refresh_rounded, size: 18),
                    label: const Text('Retry'),
                  ),
                ),
              ],
            ],
          ),
        );
      },
    );
  }
}
