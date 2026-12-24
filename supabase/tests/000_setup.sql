begin;

select plan(1);

select pass('setup');

select * from finish();

rollback;
