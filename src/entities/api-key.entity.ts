import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * An API key issued to a consumer of the gateway.
 *
 * The raw key is only ever shown once (at creation time). We store a SHA-256
 * hash of it so a database leak does not expose usable credentials.
 */
@Entity('api_keys')
export class ApiKey {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /**
   * Owning developer when the key was self-created in the portal. Null for keys
   * the platform admin issued directly.
   */
  @Index()
  @Column({ type: 'uuid', nullable: true })
  developerId: string | null;

  /** Human-friendly label, e.g. "Acme Corp production". */
  @Column()
  name: string;

  /** SHA-256 hash of the raw key. Used for lookups. */
  @Index({ unique: true })
  @Column()
  keyHash: string;

  /** First few characters of the raw key, for display only (e.g. "gw_a1b2"). */
  @Column()
  keyPrefix: string;

  /** Requests-per-minute allowed for this key. */
  @Column({ type: 'int' })
  rateLimitPerMinute: number;

  /** Disabled keys are rejected. */
  @Column({ default: true })
  active: boolean;

  /** Optional expiry. When past, the key is rejected. */
  @Column({ type: 'timestamptz', nullable: true })
  expiresAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  lastUsedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
