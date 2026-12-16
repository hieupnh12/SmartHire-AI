package com.smarthire.messaging;

import com.smarthire.tenant.assessment.service.*;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.context.annotation.Bean;
import org.springframework.messaging.handler.annotation.Header;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

@Slf4j
@Component
public class AssessmentGradeWorker {
    public static final String ESSAY_QUEUE = "assessment.essay.grade";
    public static final String CODE_QUEUE = "assessment.code.grade.q";
    private final String codeQueue;
    private final RabbitTemplate rabbit;
    private final TenantJobExecutor executor;
    private final AssessmentGradingService grading;
    public AssessmentGradeWorker(RabbitTemplate rabbit, TenantJobExecutor executor, AssessmentGradingService grading,
            @org.springframework.beans.factory.annotation.Value("${app.rabbitmq.queues.assessment-code-grade}") String codeQueue) {
        this.codeQueue = codeQueue;
        this.rabbit = rabbit; this.executor = executor; this.grading = grading;
    }
    @Bean public Queue essayGradeQueue() { return new Queue(ESSAY_QUEUE, true); }
    // Coding queue is already declared by RabbitMqConfig.
    @TransactionalEventListener
    public void publish(AssessmentGradeEvent event) {
        log.info("Enqueuing assessment grading task for submission {} in tenant {}", event.submissionId(), event.tenant());
        try {
            rabbit.convertAndSend(codeQueue, event.submissionId(), message -> {
                message.getMessageProperties().setHeader("X-Tenant-ID", event.tenant());
                return message;
            });
        } catch (org.springframework.amqp.AmqpException unavailable) {
            log.warn("RabbitMQ unavailable when enqueuing grading for submission {}: {}. Falling back to async virtual thread.",
                    event.submissionId(), unavailable.getMessage());
            Thread.ofVirtual().name("assessment-grade-fallback-" + event.submissionId()).start(() -> {
                executor.execute(event.tenant(), () -> grading.suggest(event.submissionId(), "ESSAY"));
                executor.execute(event.tenant(), () -> grading.suggest(event.submissionId(), "CODING"));
            });
        }
    }
    @RabbitListener(queues = ESSAY_QUEUE, concurrency = "3-10")
    public void essay(long id, @Header(name = "X-Tenant-ID", required = false) String tenant) {
        log.info("Received legacy essay grading task for submission {} (tenant: {})", id, tenant);
        executor.execute(tenant, () -> grading.suggest(id, "ESSAY"));
    }
    @RabbitListener(queues = "${app.rabbitmq.queues.assessment-code-grade}", concurrency = "3-10")
    public void code(long id, @Header(name = "X-Tenant-ID", required = false) String tenant) {
        log.info("Received assessment grading task (ESSAY + CODING) for submission {} (tenant: {})", id, tenant);
        executor.execute(tenant, () -> {
            grading.suggest(id, "ESSAY");
            grading.suggest(id, "CODING");
        });
    }
}
