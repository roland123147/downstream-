import {
  DynamoDBClient,
} from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import type { IncidentItem } from "../shared/model";
import { confirmReportHandler } from "./confirm-handler";

const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const tableName = process.env.TABLE_NAME;
if (!tableName) {
  throw new Error("TABLE_NAME must be configured.");
}

const handlerImplementation = confirmReportHandler({
  store: {
    async getIncident(id) {
      const result = await dynamo.send(
        new GetCommand({
          TableName: tableName,
          Key: { PK: `INCIDENT#${id}`, SK: "METADATA" },
          ConsistentRead: true,
        }),
      );
      return (result.Item as IncidentItem | undefined) ?? null;
    },
    async addConfirmation(incident, deviceHash, createdAt, severity) {
      try {
        await dynamo.send(
          new TransactWriteCommand({
            TransactItems: [
              {
                Put: {
                  TableName: tableName,
                  Item: {
                    PK: incident.PK,
                    SK: `CONFIRMATION#${deviceHash}`,
                    createdAt,
                  },
                  ConditionExpression: "attribute_not_exists(PK)",
                },
              },
              {
                Update: {
                  TableName: tableName,
                  Key: { PK: incident.PK, SK: "METADATA" },
                  UpdateExpression:
                    "SET confirmationCount = :nextCount, severity = :severity, updatedAt = :updatedAt",
                  ConditionExpression:
                    "attribute_exists(PK) AND confirmationCount = :currentCount",
                  ExpressionAttributeValues: {
                    ":nextCount": incident.confirmationCount + 1,
                    ":currentCount": incident.confirmationCount,
                    ":severity": severity,
                    ":updatedAt": createdAt,
                  },
                },
              },
            ],
          }),
        );
        return "created";
      } catch (error) {
        if (!(error instanceof Error) || error.name !== "TransactionCanceledException") {
          throw error;
        }
        const confirmation = await dynamo.send(
          new GetCommand({
            TableName: tableName,
            Key: {
              PK: incident.PK,
              SK: `CONFIRMATION#${deviceHash}`,
            },
            ConsistentRead: true,
          }),
        );
        if (confirmation.Item) return "duplicate";
        const latest = await dynamo.send(
          new GetCommand({
            TableName: tableName,
            Key: { PK: incident.PK, SK: "METADATA" },
            ConsistentRead: true,
          }),
        );
        return latest.Item ? "retry" : "not_found";
      }
    },
  },
  rateLimits: {
    async consume(subjectHash, windowStart, expiresAt, limit) {
      try {
        await dynamo.send(
          new UpdateCommand({
            TableName: tableName,
            Key: {
              PK: `RATELIMIT#${subjectHash}`,
              SK: `WINDOW#${windowStart}`,
            },
            UpdateExpression: "SET expiresAt = :expiresAt ADD requestCount :one",
            ConditionExpression:
              "attribute_not_exists(requestCount) OR requestCount < :limit",
            ExpressionAttributeValues: {
              ":expiresAt": expiresAt,
              ":one": 1,
              ":limit": limit,
            },
          }),
        );
        return true;
      } catch (error) {
        if (error instanceof Error && error.name === "ConditionalCheckFailedException") {
          return false;
        }
        throw error;
      }
    },
  },
});

export const handler: APIGatewayProxyHandlerV2 = async (event) =>
  handlerImplementation(event);
