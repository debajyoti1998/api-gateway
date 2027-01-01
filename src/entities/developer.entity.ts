import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * A self-service consumer of the gateway. Developers sign up, log in, and manage
 * their own API keys in the developer portal. Their subscription `tier`
 * determines the rate limit applied to the keys they create.
 */
@Entity('developers')
export class Developer {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column()
  email: string;

  /** bcrypt hash of the password — never the plaintext. */
  @Column()
  passwordHash: string;

  @Column({ type: 'varchar', nullable: true })
  name: string | null;

  /** Subscription tier name (see src/developer/tiers.ts). */
  @Column({ default: 'free' })
  tier: string;

  @Column({ default: true })
  active: boolean;

  // ---- Billing (Stripe) ----
  @Column({ type: 'varchar', nullable: true })
  stripeCustomerId: string | null;

  @Column({ type: 'varchar', nullable: true })
  stripeSubscriptionId: string | null;

  // ---- Email verification ----
  @Column({ default: false })
  emailVerified: boolean;

  @Column({ type: 'varchar', nullable: true })
  verifyTokenHash: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  verifyTokenExpiresAt: Date | null;

  // ---- Password reset ----
  @Column({ type: 'varchar', nullable: true })
  resetTokenHash: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  resetTokenExpiresAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
