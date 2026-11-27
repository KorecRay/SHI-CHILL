/// <reference types="node" />
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { describe, it } from 'node:test';
import { assignStudentIds, deptDigits, type PendingUser } from '../../scripts/backfill-student-ids.ts';
import { hashAdminPassword } from '../../scripts/create-admin.ts';

const depts = new Map([
    ['資工系（學）', 'SU47'],
    ['教育系（學）', 'EU00'],
    ['共同科', 'CU'],
]);
const user = (id: string, major_dept: string, created_at: number): PendingUser => ({ id, major_dept, created_at });

describe('backfill-student-ids', () => {
    it('numbers each prefix by created_at; unknown departments use 00', () => {
        const users = [user('b', '資工系（學）', 20), user('a', '資工系（學）', 10), user('c', '教育系（學）', 15), user('d', '不存在系', 5), user('e', '共同科', 6)];
        assert.deepEqual(assignStudentIds(users, depts, new Map()), [
            { id: 'd', studentId: '41500001S' },
            { id: 'e', studentId: '41500002S' },
            { id: 'a', studentId: '41547001S' },
            { id: 'c', studentId: '41500003S' },
            { id: 'b', studentId: '41547002S' },
        ]);
        assert.equal(deptDigits(depts, '共同科'), '00', 'a dept code without trailing digits counts as unknown');
    });

    it('a rerun continues after the highest serial already taken', () => {
        assert.deepEqual(assignStudentIds([user('n', '資工系（學）', 1)], depts, new Map([['41547', 31]])), [{ id: 'n', studentId: '41547032S' }]);
    });

    it('every generated ID matches the registration format', () => {
        const many = Array.from({ length: 50 }, (_, i) => user(`u${i}`, i % 2 ? '資工系（學）' : 'x', i));
        for (const { studentId } of assignStudentIds(many, depts, new Map())) assert.match(studentId, /^[468]\d{7}[A-Z]$/);
    });
});

describe('create-admin', () => {
    it('hashes exactly like the Worker (WebCrypto PBKDF2-SHA256, 256 bits)', async () => {
        const salt = Buffer.from('00112233445566778899aabbccddeeff', 'hex');
        const ours = hashAdminPassword('correct-horse', salt, 1000);
        const key = await webcrypto.subtle.importKey('raw', new Uint8Array(new TextEncoder().encode('correct-horse')), 'PBKDF2', false, ['deriveBits']);
        const bits = await webcrypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(salt), iterations: 1000 }, key, 256);
        assert.equal(ours.hash, Buffer.from(bits).toString('hex'));
        assert.equal(ours.salt, '00112233445566778899aabbccddeeff');
        assert.equal(hashAdminPassword('x'.repeat(8)).iterations, 100_000, 'default iterations match src/auth.ts');
    });
});
