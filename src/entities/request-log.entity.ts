import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * One row per proxied request. Powers the usage stats on the dashboard.
 */
@Entity('request_logs')
export class RequestLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  apiKeyId: string | null;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  routeId: string | null;

  @Column()
  method: string;

  @Column()
  path: string;

  @Column({ type: 'int' })
  statusCode: number;

  @Column({ type: 'int' })
  durationMs: number;

  @Column({ nullable: true })
  ip: string;

  @Index()
  @CreateDateColumn()
  createdAt: Date;
}
