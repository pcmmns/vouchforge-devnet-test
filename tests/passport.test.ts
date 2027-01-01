import test from 'node:test'
import assert from 'node:assert/strict'
import { entryView } from '../app/page'
import { buildPassport, doneStatement, promiseStatement, type Signed } from '../lib/passport'

const creator = 'CreatorWa11et1111111111111111111111111111111'
const stranger = 'StrangerWa11et111111111111111111111111111111'
const mint = '8gNX3MsLrW2Dsq7xTkawrKLNZaxrEgC3RXiMwsu8HdGM'
const at = (date: string) => Date.parse(date + 'T12:00:00Z') / 1000

function memo(signature: string, date: string, statement: string, payer = creator): Signed {
  return {
    signature: signature.padEnd(88, '1'),
    blockTime: at(date),
    transaction: {
      message: {
        accountKeys: [{ pubkey: payer, signer: true }],
        instructions: [
          {
            programId: 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
            parsed: JSON.stringify({ app: 'VouchForge', cluster: 'devnet', mint, statement }),
          },
        ],
      },
    },
    meta: { err: null },
  }
}

test('passport scores promises from block time, not from the creator', () => {
  const id = (s: string) => s.padEnd(20, '1')
  const { pledges } = buildPassport(
    creator,
    [
      memo('Kept', '2027-01-01', promiseStatement('2027-01-05', 'Ship site')),
      memo('Late', '2027-01-01', promiseStatement('2027-01-02', 'Ship app')),
      memo('Missed', '2027-01-01', promiseStatement('2027-01-03', 'Ship docs')),
      memo('Waiting', '2027-01-01', promiseStatement('2027-02-01', 'Ship more')),
      memo('Backdated', '2027-01-04', promiseStatement('2027-01-01', 'Already did it')),
      memo('d1', '2027-01-05', doneStatement(id('Kept'), 'see site')),
      memo('d2', '2027-01-06', doneStatement(id('Late'), 'see app')),
      memo('forged', '2027-01-02', doneStatement(id('Missed'), 'fake'), stranger),
      memo('spam', '2027-01-02', promiseStatement('2027-03-01', 'Send me SOL'), stranger),
    ],
    at('2027-01-10'),
  )
  assert.deepEqual(Object.fromEntries(pledges.map((p) => [p.text, p.status])), {
    'Ship site': 'done',
    'Ship app': 'late',
    'Ship docs': 'overdue',
    'Ship more': 'open',
  })
})

test('passport lists a launch only when the wallet paid and a new mint signed', () => {
  const pump = (first: string, signers: string[]): Signed => ({
    signature: first,
    blockTime: 1,
    transaction: {
      message: {
        accountKeys: signers.map((pubkey) => ({ pubkey, signer: true })),
        instructions: [{ programId: '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P', accounts: [first] }],
      },
    },
    meta: { err: null, logMessages: ['Program log: Instruction: CreateV2'] },
  })
  const { launches } = buildPassport(
    creator,
    [pump(mint, [creator, mint]), pump('global', [creator]), pump('other', [stranger, 'other'])],
    2,
  )
  assert.deepEqual(
    launches.map((l) => l.mint),
    [mint],
  )
  assert.deepEqual(entryView('?creator=' + creator), { view: 'Passport', creator })
})
