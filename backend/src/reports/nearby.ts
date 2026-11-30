import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { neighboringGeohashes } from "../shared/geohash";
import type { IncidentItem } from "../shared/model";
import { nearbyReportsHandler } from "./nearby-handler";

const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const tableName = process.env.TABLE_NAME;
if (!tableName) {
  throw new Error("TABLE_NAME must be configured.");
}

const handlerImplementation = nearbyReportsHandler({
  store: {
    async nearby(latitude, longitude) {
      const hashes = neighboringGeohashes(latitude, longitude);
      const results = await Promise.all(
        hashes.map((hash) =>
          dynamo.send(
            new QueryCommand({
              TableName: tableName,
              IndexName: "GeohashIndex",
              KeyConditionExpression: "GSI3PK = :geohash",
              ExpressionAttributeValues: { ":geohash": `GEO#${hash}` },
              ScanIndexForward: false,
              Limit: 100,
            }),
          ),
        ),
      );
      return results.flatMap((result) =>
        (result.Items ?? []) as IncidentItem[],
      );
    },
  },
});

export const handler: APIGatewayProxyHandlerV2 = async (event) =>
  handlerImplementation(event);
