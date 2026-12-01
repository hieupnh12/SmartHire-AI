package com.smarthire.multitenancy.datasource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;

class TenantSchemaBootstrapTest {

    @Test
    void appliesMissingColumnsForOutOfOrderMigrations() throws Exception {
        DataSource dataSource = mock(DataSource.class);
        Connection connection = mock(Connection.class);
        Statement statement = mock(Statement.class);
        when(dataSource.getConnection()).thenReturn(connection);
        when(connection.createStatement()).thenReturn(statement);

        List<String> executed = new ArrayList<>();
        when(statement.execute(anyString())).thenAnswer(inv -> {
            executed.add(inv.getArgument(0, String.class));
            return false;
        });
        when(statement.executeQuery(anyString())).thenAnswer(inv -> {
            String sql = inv.getArgument(0, String.class);
            ResultSet rs = mock(ResultSet.class);
            when(rs.next()).thenReturn(true);
            if (sql.contains("information_schema.tables")) {
                when(rs.getLong(1)).thenReturn(1L);
            } else if (sql.contains("information_schema.columns") && sql.contains("CHARACTER_MAXIMUM_LENGTH")) {
                when(rs.getLong(1)).thenReturn(64L);
            } else if (sql.contains("IS_NULLABLE")) {
                when(rs.getString(1)).thenReturn("NO");
            } else {
                when(rs.getLong(1)).thenReturn(0L);
            }
            return rs;
        });

        new TenantSchemaBootstrap().apply(dataSource);

        assertThat(executed).anyMatch(s -> s.contains("`submissions` ADD COLUMN `screen_recording_url`"));
        assertThat(executed).anyMatch(s -> s.contains("`submissions` ADD COLUMN `proctor_approved`"));
        assertThat(executed).anyMatch(s -> s.contains("`tests` ADD COLUMN `origin`"));
        assertThat(executed).anyMatch(s -> s.contains("`tests` ADD COLUMN `auto_grading_enabled`"));
        assertThat(executed).anyMatch(s -> s.contains("`answers` ADD COLUMN `evaluation_json`"));
        assertThat(executed).anyMatch(s -> s.contains("CREATE TABLE IF NOT EXISTS saved_jobs"));
        assertThat(executed).anyMatch(s -> s.contains("CREATE TABLE IF NOT EXISTS ai_localized_contents"));
        assertThat(executed).anyMatch(s -> s.contains("CREATE TABLE IF NOT EXISTS ai_interview_rag_audits"));
    }
}
