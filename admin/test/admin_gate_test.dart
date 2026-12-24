import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:peach_admin/admin_gate.dart';
import 'package:peach_admin/admin_repository.dart';
import 'package:peach_admin/dashboard_screen.dart';

class MockAdminRepository extends Mock implements AdminRepository {}

void main() {
  testWidgets('signed-out user sees the staff sign-in form', (tester) async {
    final repository = MockAdminRepository();
    when(() => repository.currentUserEmail).thenReturn(null);

    await tester.pumpWidget(MaterialApp(home: AdminGate(repository: repository)));
    await tester.pumpAndSettle();

    expect(find.text('Peach Music Admin'), findsOneWidget);
    expect(find.byKey(const Key('admin-signin')), findsOneWidget);
    expect(find.byType(DashboardScreen), findsNothing);
  });

  testWidgets('non-admin user sees the staff-only message and no dashboard widgets', (tester) async {
    final repository = MockAdminRepository();
    when(() => repository.currentUserEmail).thenReturn('staff@example.com');
    when(() => repository.isAdmin()).thenAnswer((_) async => false);

    await tester.pumpWidget(MaterialApp(home: AdminGate(repository: repository)));
    await tester.pumpAndSettle();

    expect(find.text('This area is for Peach Music staff'), findsOneWidget);
    expect(find.byType(DashboardScreen), findsNothing);
    expect(find.byType(TabBar), findsNothing);
    expect(find.text('Profiles'), findsNothing);
    verifyNever(() => repository.dashboard());
    verifyNever(() => repository.listJobs(status: any(named: 'status'), page: any(named: 'page'), pageSize: any(named: 'pageSize')));
  });

  testWidgets('admin user sees the four admin tabs and the dashboard', (tester) async {
    final repository = MockAdminRepository();
    when(() => repository.currentUserEmail).thenReturn('admin@example.com');
    when(() => repository.isAdmin()).thenAnswer((_) async => true);
    when(() => repository.dashboard()).thenAnswer((_) async => const DashboardData(
          profiles: 5,
          songs: 2,
          artists: 2,
          albums: 1,
          audioAssets: 2,
          storageBytes: 2048,
          jobsByStatus: {'completed': 2, 'failed': 1},
          failedJobs: 1,
        ));
    when(() => repository.providers()).thenAnswer((_) async => [
          {'slug': 'audius', 'display_name': 'Audius', 'is_enabled': false, 'config': <String, dynamic>{}},
        ]);

    await tester.pumpWidget(MaterialApp(home: AdminGate(repository: repository)));
    await tester.pumpAndSettle();

    expect(find.byType(DashboardScreen), findsOneWidget);
    expect(find.text('Dashboard'), findsOneWidget);
    expect(find.text('Jobs'), findsOneWidget);
    expect(find.text('Catalogue'), findsOneWidget);
    expect(find.text('Users'), findsOneWidget);
    expect(find.text('Profiles'), findsOneWidget);
    expect(find.text('5'), findsOneWidget);
    expect(find.text('No data yet'), findsOneWidget);
    expect(find.text('This area is for Peach Music staff'), findsNothing);
  });

  testWidgets('non-admin never triggers admin data loads', (tester) async {
    final repository = MockAdminRepository();
    when(() => repository.currentUserEmail).thenReturn('user@example.com');
    when(() => repository.isAdmin()).thenAnswer((_) async => false);

    await tester.pumpWidget(MaterialApp(home: AdminGate(repository: repository)));
    await tester.pumpAndSettle();

    verify(() => repository.isAdmin()).called(1);
    verifyNever(() => repository.dashboard());
    verifyNever(() => repository.users(page: any(named: 'page'), pageSize: any(named: 'pageSize')));
    verifyNever(() => repository.songs(page: any(named: 'page'), query: any(named: 'query'), pageSize: any(named: 'pageSize')));
  });
}
