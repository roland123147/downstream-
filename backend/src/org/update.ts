import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import type { IncidentItem } from "../shared/model";
import { updateOrganisationReportHandler } from "./update-handler";

const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const tableName = process.env.TABLE_NAME;
if (!tableName) {
  throw new Error("TABLE_NAME must be configured.");
}

const handlerImplementation = updateOrganisationReportHandler({
  store: {
    async get(id) {
      const result = await dynamo.send(
        new GetCommand({
          TableName: tableName,
          Key: { PK: `INCIDENT#${id}`, SK: "METADATA" },
          ConsistentRead: true,
        }),
      );
      return (result.Item as IncidentItem | undefined) ?? null;
    },
    async update(incident, status, assignedTeam, updatedAt) {
      const expressionValues: Record<string, string> = {
        ":nextStatus": status,
        ":statusPartition": `STATUS#${status}`,
        ":updatedAt": updatedAt,
        ":currentStatus": incident.status,
        ":currentUpdatedAt": incident.updatedAt,
      };
      let updateExpression =
        "SET #status = :nextStatus, GSI2PK = :statusPartition, updatedAt = :updatedAt";
      if (assignedTeam === null) {
        updateExpression += " REMOVE assignedTeam";
      } else if (assignedTeam !== undefined) {
        updateExpression += ", assignedTeam = :assignedTeam";
        expressionValues[":assignedTeam"] = assignedTeam;
      }

      try {
        const result = await dynamo.send(
          new UpdateCommand({
            TableName: tableName,
            Key: { PK: incident.PK, SK: "METADATA" },
            UpdateExpression: updateExpression,
            ConditionExpression:
              "attribute_exists(PK) AND #status = :currentStatus AND updatedAt = :currentUpdatedAt",
            ExpressionAttributeNames: { "#status": "status" },
            ExpressionAttributeValues: expressionValues,
            ReturnValues: "ALL_NEW",
          }),
        );
        return (result.Attributes as IncidentItem | undefined) ?? null;
      } catch (error) {
        if (
          error instanceof Error &&
          error.name === "ConditionalCheckFailedException"
        ) {
          return null;
        }
        throw error;
      }
    },
  },
});

export const handler: APIGatewayProxyHandlerV2 = async (event) =>
  handlerImplementation(event);
