export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      app_settings: {
        Row: {
          id: number
          internal_domains: string[]
          last_sync_error: string | null
          last_synced_at: string | null
          lawyer_aliases: string[]
          lawyer_emails: string[]
          lawyer_name: string
          sync_cursor: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          internal_domains?: string[]
          last_sync_error?: string | null
          last_synced_at?: string | null
          lawyer_aliases?: string[]
          lawyer_emails?: string[]
          lawyer_name?: string
          sync_cursor?: string
          updated_at?: string
        }
        Update: {
          id?: number
          internal_domains?: string[]
          last_sync_error?: string | null
          last_synced_at?: string | null
          lawyer_aliases?: string[]
          lawyer_emails?: string[]
          lawyer_name?: string
          sync_cursor?: string
          updated_at?: string
        }
        Relationships: []
      }
      case_remark_images: {
        Row: {
          case_id: string
          content_type: string
          created_at: string
          created_by: string
          id: string
          name: string
          size: number
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          case_id: string
          content_type: string
          created_at?: string
          created_by: string
          id?: string
          name: string
          size: number
          storage_path: string
        }
        Update: {
          case_id?: string
          content_type?: string
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          size?: number
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_remark_images_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "cases"
            referencedColumns: ["id"]
          },
        ]
      }
      cases: {
        Row: {
          branch: string
          case_no: string
          category: string
          consult_lawyer: string
          consult_lawyer_id: string | null
          created_at: string
          department: string
          id: string
          last_activity_at: string
          remark: string
          requester_email: string
          requester_name: string
          status: string
          subject: string
          summary: string
        }
        ComputedFields: never
        Insert: {
          branch?: string
          case_no?: string
          category?: string
          consult_lawyer?: string
          consult_lawyer_id?: string | null
          created_at?: string
          department?: string
          id?: string
          last_activity_at?: string
          remark?: string
          requester_email?: string
          requester_name?: string
          status?: string
          subject?: string
          summary?: string
        }
        Update: {
          branch?: string
          case_no?: string
          category?: string
          consult_lawyer?: string
          consult_lawyer_id?: string | null
          created_at?: string
          department?: string
          id?: string
          last_activity_at?: string
          remark?: string
          requester_email?: string
          requester_name?: string
          status?: string
          subject?: string
          summary?: string
        }
        Relationships: [
          {
            foreignKeyName: "cases_consult_lawyer_id_fkey"
            columns: ["consult_lawyer_id"]
            isOneToOne: false
            referencedRelation: "lawyers"
            referencedColumns: ["id"]
          },
        ]
      }
      lawyers: {
        Row: {
          aliases: string[]
          created_at: string
          emails: string[]
          firm: string
          id: string
          is_default: boolean
          name: string
          phone: string
        }
        ComputedFields: never
        Insert: {
          aliases?: string[]
          created_at?: string
          emails?: string[]
          firm?: string
          id?: string
          is_default?: boolean
          name?: string
          phone?: string
        }
        Update: {
          aliases?: string[]
          created_at?: string
          emails?: string[]
          firm?: string
          id?: string
          is_default?: boolean
          name?: string
          phone?: string
        }
        Relationships: []
      }
      mails: {
        Row: {
          ai_note: string
          ai_summary: string
          attachments: NonNullable<Json>
          body_text: string
          case_id: string | null
          conversation_id: string | null
          created_at: string
          evidence_checked_at: string | null
          forward_body: string
          forward_error: string | null
          forward_status: string
          forward_subject: string
          forward_to: string[]
          forwarded_at: string | null
          forwarded_by: string | null
          from_email: string
          from_name: string
          id: string
          kind: string
          original_cc: NonNullable<Json>
          original_to: NonNullable<Json>
          received_at: string
          sent_conversation_id: string | null
          source_message_id: string
          subject: string
        }
        ComputedFields: never
        Insert: {
          ai_note?: string
          ai_summary?: string
          attachments?: NonNullable<Json>
          body_text?: string
          case_id?: string | null
          conversation_id?: string | null
          created_at?: string
          evidence_checked_at?: string | null
          forward_body?: string
          forward_error?: string | null
          forward_status?: string
          forward_subject?: string
          forward_to?: string[]
          forwarded_at?: string | null
          forwarded_by?: string | null
          from_email: string
          from_name?: string
          id?: string
          kind: string
          original_cc?: NonNullable<Json>
          original_to?: NonNullable<Json>
          received_at: string
          sent_conversation_id?: string | null
          source_message_id: string
          subject?: string
        }
        Update: {
          ai_note?: string
          ai_summary?: string
          attachments?: NonNullable<Json>
          body_text?: string
          case_id?: string | null
          conversation_id?: string | null
          created_at?: string
          evidence_checked_at?: string | null
          forward_body?: string
          forward_error?: string | null
          forward_status?: string
          forward_subject?: string
          forward_to?: string[]
          forwarded_at?: string | null
          forwarded_by?: string | null
          from_email?: string
          from_name?: string
          id?: string
          kind?: string
          original_cc?: NonNullable<Json>
          original_to?: NonNullable<Json>
          received_at?: string
          sent_conversation_id?: string | null
          source_message_id?: string
          subject?: string
        }
        Relationships: [
          {
            foreignKeyName: "mails_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "cases"
            referencedColumns: ["id"]
          },
        ]
      }
      sign_in_attempts: {
        Row: {
          attempts: number
          key: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          attempts: number
          key: string
          window_start?: string
        }
        Update: {
          attempts?: number
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      staff_accounts: {
        Row: {
          created_at: string
          display_name: string
          enabled: boolean
          id: string
          must_change_password: boolean
          password_hash: string
          session_version: number
          username: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string
          enabled?: boolean
          id?: string
          must_change_password?: boolean
          password_hash: string
          session_version?: number
          username: string
        }
        Update: {
          created_at?: string
          display_name?: string
          enabled?: boolean
          id?: string
          must_change_password?: boolean
          password_hash?: string
          session_version?: number
          username?: string
        }
        Relationships: []
      }
      staff_members: {
        Row: {
          created_at: string
          email: string | null
          id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          id?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          user_id?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      is_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
      return_sign_in_attempt: { Args: { _key: string }; Returns: undefined }
      take_sign_in_attempt: {
        Args: { _key: string; _limit: number; _window: string }
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
