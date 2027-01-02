import { IsString, MaxLength, MinLength } from 'class-validator';

/** Body for evaluating a destination against an environment's effective egress policy. */
export class EvaluateEgressDestinationDto {
  /** Hostname, IP address or URL (scheme / path optional). */
  @IsString()
  @MinLength(1)
  @MaxLength(2048)
  destination!: string;
}

/** Result of {@link EvaluateEgressDestinationDto}. */
export class EgressEvaluationResponseDto {
  host!: string;
  decision!: 'allowed' | 'blocked' | 'observed';
  rule!: string | null;
  matchedEntry?: string | null;
  source?: string | null;
  mode!: string;
  /** Plain-HTTP URL rules only apply to `http://` URLs (HTTPS paths are not visible without TLS interception). */
  scheme?: 'http' | 'https' | null;
}
