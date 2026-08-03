import { hashPassword } from '@/lib/auth'

/**
 * Prints an ACCESS_PASSWORD_HASH line for .env.local.
 *
 *   npx tsx scripts/hash-password.mts 'your password here'
 *
 * The password is hashed with scrypt and never stored in plaintext.
 */
const password = process.argv[2]
if (!password) {
  console.error("Usage: npx tsx scripts/hash-password.mts '<password>'")
  process.exit(1)
}
console.log(`ACCESS_PASSWORD_HASH=${hashPassword(password)}`)
