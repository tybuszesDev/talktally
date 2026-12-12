export type Maybe<T> = T | null;
export type InputMaybe<T> = Maybe<T>;
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
  ID: { input: string; output: string; }
  String: { input: string; output: string; }
  Boolean: { input: boolean; output: boolean; }
  Int: { input: number; output: number; }
  Float: { input: number; output: number; }
  AWSDate: { input: string; output: string; }
  AWSDateTime: { input: string; output: string; }
  AWSEmail: { input: string; output: string; }
  AWSIPAddress: { input: string; output: string; }
  AWSJSON: { input: string; output: string; }
  AWSPhone: { input: string; output: string; }
  AWSTime: { input: string; output: string; }
  AWSTimestamp: { input: number; output: number; }
  AWSURL: { input: string; output: string; }
};

export type DailyCapacity = {
  __typename?: 'DailyCapacity';
  defaultMinutes: Scalars['Int']['output'];
  weekdayOverrides: Array<WeekdayMinutes>;
};

export type Me = {
  __typename?: 'Me';
  id: Scalars['ID']['output'];
  minimumClientVersion: Scalars['String']['output'];
  settings: Settings;
};

export type Mutation = {
  __typename?: 'Mutation';
  updateSettings: Me;
};


export type MutationUpdateSettingsArgs = {
  input: UpdateSettingsInput;
};

export type Query = {
  __typename?: 'Query';
  me: Me;
};

export type Settings = {
  __typename?: 'Settings';
  activeProjectId?: Maybe<Scalars['ID']['output']>;
  autoApplyThreshold: Scalars['Float']['output'];
  dailyCapacity: DailyCapacity;
  dictationLanguage: Scalars['String']['output'];
  timeZone: Scalars['String']['output'];
};

export type UpdateSettingsInput = {
  dictationLanguage?: InputMaybe<Scalars['String']['input']>;
  timeZone?: InputMaybe<Scalars['String']['input']>;
};

export type Weekday =
  | 'FRI'
  | 'MON'
  | 'SAT'
  | 'SUN'
  | 'THU'
  | 'TUE'
  | 'WED';

export type WeekdayMinutes = {
  __typename?: 'WeekdayMinutes';
  minutes: Scalars['Int']['output'];
  weekday: Weekday;
};
